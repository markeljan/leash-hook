import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRightLeft,
  Award,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Layers,
  Loader2,
  Search,
  Settings2,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { parseAbiItem, zeroAddress, type Address, type PublicClient } from 'viem';
import { useAccount, useWriteContract } from 'wagmi';
import { leashHookAbi } from '../generated/abis';
import type { DeploymentManifest } from '../generated/deployments';
import {
  firstValidationError,
  hasValidationErrors,
  MAX_INT24,
  MAX_UINT16,
  validateGuardrailsAndRange,
  type GuardrailsConfig,
} from '../lib/guardrails';
import {
  computeValueDelta,
  decodeContractError,
  explorerAddressUrl,
  formatBpsPercent,
  formatTick,
  formatTokenAmount,
  isNonZeroAddress,
  shortAddress,
} from '../lib/format';
import {
  getStrategyMetaByAddress,
  STRATEGY_META,
  STRATEGY_ORDER,
  type StrategyKey,
  type StrategyMeta,
} from '../lib/strategies';
import { ModalDialog } from './ModalDialog';

const DEPOSITED_EVENT = parseAbiItem(
  'event Deposited(uint256 indexed id, address indexed owner, bytes32 indexed poolId, address strategy, int24 tickLower, int24 tickUpper, uint128 liquidity)',
);

const DIRECT_SCAN_CAP = 50;
const BOUNDED_LOG_LOOKBACK_BLOCKS = 9_000n;

interface PositionsManagerProps {
  publicClient: PublicClient;
  manifest: DeploymentManifest;
  isReady: boolean;
  strategyLookup: Map<string, StrategyMeta>;
  nextId: bigint | null;
  refreshNonce: number;
  onMutated: () => void;
}

interface SeededPillInfo {
  id: bigint;
  strategy: Address;
  autoRebalance: boolean;
  rebalanced: boolean;
}

interface PositionsQueryData {
  positions: HydratedPosition[];
  seededPills: SeededPillInfo[];
  showingDemoFallback: boolean;
}

interface HydratedPosition {
  id: bigint;
  owner: Address;
  tickLower: number;
  tickUpper: number;
  benchLower: number;
  benchUpper: number;
  lastMoveDay: number;
  movesToday: number;
  strategy: Address;
  liquidity: bigint;
  benchLiquidity: bigint;
  idle0: bigint;
  idle1: bigint;
  rails: GuardrailsConfig;
  autoRebalance: boolean;
  actualValue: bigint | null;
  benchValue: bigint | null;
  perfFeeBps: number;
  author: Address;
  preview:
    | { status: 'ready'; move: boolean; allowed: boolean; newLower: number; newUpper: number }
    | { status: 'no_closed_block' }
    | { status: 'error'; message: string };
}

export function PositionsManager({
  publicClient,
  manifest,
  isReady,
  strategyLookup,
  nextId,
  refreshNonce,
  onMutated,
}: PositionsManagerProps) {
  const idPrefix = useId();
  const { address, isConnected, chainId: walletChainId } = useAccount();
  const { writeContractAsync } = useWriteContract();

  const [lookupInput, setLookupInput] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [pinnedIds, setPinnedIds] = useState<bigint[]>([]);

  // Modal states
  const [editingPos, setEditingPos] = useState<HydratedPosition | null>(null);
  const [editRails, setEditRails] = useState<GuardrailsConfig | null>(null);
  const editFormRef = useRef<HTMLFormElement>(null);
  const [migratingPos, setMigratingPos] = useState<HydratedPosition | null>(null);
  const [migrateTarget, setMigrateTarget] = useState<StrategyKey>('volatility');
  const [withdrawingPos, setWithdrawingPos] = useState<HydratedPosition | null>(null);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setPinnedIds([]);
    setLookupInput('');
    setLookupError(null);
    setActionStatus(null);
    setActionError(null);
    setEditingPos(null);
    setEditRails(null);
    setMigratingPos(null);
    setWithdrawingPos(null);
  }, [manifest.chainId, manifest.leashHook]);

  const spacing = manifest.demoPool.tickSpacing || 60;
  const wrongNetwork = isConnected && walletChainId !== manifest.chainId;
  const token0Symbol = manifest.demoPool.token0Symbol;
  const token1Symbol = manifest.demoPool.token1Symbol;

  // Discover positions directly via getPosition(1..min(nextId-1, 50)) so public RPCs
  // (like Unichain Sepolia) never hit eth_getLogs block-range limits.
  const positionsQuery = useQuery<PositionsQueryData>({
    queryKey: [
      'positions-manager',
      manifest.chainId,
      manifest.rpcUrl,
      manifest.leashHook,
      address ?? 'readonly',
      pinnedIds.map((x) => x.toString()),
      nextId !== null ? nextId.toString() : 'loading',
      refreshNonce,
    ],
    enabled: isReady && nextId !== null,
    staleTime: 6_000,
    retry: 2,
    retryDelay: 500,
    queryFn: async () => {
      const idSet = new Set<bigint>(pinnedIds);
      const totalCreated = nextId && nextId > 1n ? Number(nextId - 1n) : 0;
      const scanCap = Math.min(totalCreated, DIRECT_SCAN_CAP);

      // Only fall back to a bounded recent eth_getLogs query if a connected user exists
      // on a pool that has grown past the direct sequential scan cap (50 positions).
      if (address && totalCreated > DIRECT_SCAN_CAP) {
        try {
          const latestBlock = await publicClient.getBlockNumber();
          const fromBlock =
            latestBlock > BOUNDED_LOG_LOOKBACK_BLOCKS
              ? latestBlock - BOUNDED_LOG_LOOKBACK_BLOCKS
              : 0n;
          const logs = await publicClient.getLogs({
            address: manifest.leashHook,
            event: DEPOSITED_EVENT,
            args: { owner: address },
            fromBlock,
            toBlock: 'latest',
          });
          for (const log of logs) {
            if (log.args.id !== undefined) {
              idSet.add(BigInt(log.args.id));
            }
          }
        } catch {
          // Bounded log query is strictly supplemental; direct position scan still runs.
        }
      }

      const scanIds: bigint[] = [];
      for (let i = 1; i <= scanCap; i++) {
        scanIds.push(BigInt(i));
      }

      const readPosition = (id: bigint) =>
        publicClient
          .readContract({
            address: manifest.leashHook,
            abi: leashHookAbi,
            functionName: 'getPosition',
            args: [id],
          })
          .catch(() => null);

      type RawPos = NonNullable<Awaited<ReturnType<typeof readPosition>>>;
      const rawPosCache = new Map<bigint, RawPos>();
      const activeScannedIds: bigint[] = [];
      let ownedFound = 0;

      if (scanIds.length > 0) {
        const scanned = await Promise.all(
          scanIds.map((id) => readPosition(id).then((pos) => ({ id, pos }))),
        );
        for (const item of scanned) {
          if (!item.pos || item.pos.owner.toLowerCase() === zeroAddress) continue;
          rawPosCache.set(item.id, item.pos);
          activeScannedIds.push(item.id);
          const isOwned =
            Boolean(address) &&
            item.pos.owner.toLowerCase() === address!.toLowerCase();
          if (isOwned) {
            ownedFound += 1;
            idSet.add(item.id);
          }
        }
      }

      // Build rich 1-click quick-inspection pills for up to 5 active seeded positions.
      const pillIds = activeScannedIds.slice(0, 5);
      const pillAutoFlags = await Promise.all(
        pillIds.map((id) =>
          publicClient
            .readContract({
              address: manifest.leashHook,
              abi: leashHookAbi,
              functionName: 'isAutoRebalance',
              args: [id],
            })
            .catch(() => false),
        ),
      );
      const autoFlagCache = new Map<bigint, boolean>();
      const seededPills: SeededPillInfo[] = pillIds.map((id, idx) => {
        const pos = rawPosCache.get(id)!;
        const autoRebalance = Boolean(pillAutoFlags[idx]);
        autoFlagCache.set(id, autoRebalance);
        return {
          id,
          strategy: pos.strategy,
          autoRebalance,
          rebalanced:
            Number(pos.tickLower) !== Number(pos.benchLower) ||
            Number(pos.tickUpper) !== Number(pos.benchUpper),
        };
      });

      // In read-only mode (or when connected wallet has 0 positions and nothing pinned),
      // showcase the live seeded pool positions immediately without typing an ID.
      const showingDemoFallback = ownedFound === 0 && idSet.size === 0 && activeScannedIds.length > 0;
      if (showingDemoFallback) {
        for (const id of activeScannedIds.slice(0, 3)) {
          idSet.add(id);
        }
      }

      const targetIds = Array.from(idSet);
      if (targetIds.length === 0) {
        return { positions: [], seededPills, showingDemoFallback: false };
      }

      const hydrated = await Promise.all(
        targetIds.map(async (id): Promise<HydratedPosition | null> => {
          const rawPos = rawPosCache.get(id) ?? (await readPosition(id));

          if (!rawPos || rawPos.owner.toLowerCase() === zeroAddress) return null;

          const cachedAuto = autoFlagCache.get(id);
          const [autoFlag, perfRes, stratRes, previewRes] = await Promise.all([
            cachedAuto !== undefined
              ? Promise.resolve(cachedAuto)
              : publicClient
                  .readContract({
                    address: manifest.leashHook,
                    abi: leashHookAbi,
                    functionName: 'isAutoRebalance',
                    args: [id],
                  })
                  .catch(() => false),
            publicClient
              .readContract({
                address: manifest.leashHook,
                abi: leashHookAbi,
                functionName: 'performance',
                args: [id],
              })
              .catch(() => null),
            publicClient
              .readContract({
                address: manifest.leashHook,
                abi: leashHookAbi,
                functionName: 'strategies',
                args: [rawPos.strategy],
              })
              .catch(() => null),
            publicClient
              .readContract({
                address: manifest.leashHook,
                abi: leashHookAbi,
                functionName: 'previewPoke',
                args: [id],
              })
              .then(
                ([move, allowed, newLower, newUpper]) =>
                  ({
                    status: 'ready' as const,
                    move: Boolean(move),
                    allowed: Boolean(allowed),
                    newLower: Number(newLower),
                    newUpper: Number(newUpper),
                  }),
              )
              .catch((err) => {
                const msg = decodeContractError(err);
                if (msg.includes('NoClosedBlock')) {
                  return { status: 'no_closed_block' as const };
                }
                return { status: 'error' as const, message: msg };
              }),
          ]);

          return {
            id,
            owner: rawPos.owner,
            tickLower: Number(rawPos.tickLower),
            tickUpper: Number(rawPos.tickUpper),
            benchLower: Number(rawPos.benchLower),
            benchUpper: Number(rawPos.benchUpper),
            lastMoveDay: Number(rawPos.lastMoveDay),
            movesToday: Number(rawPos.movesToday),
            strategy: rawPos.strategy,
            liquidity: BigInt(rawPos.liquidity),
            benchLiquidity: BigInt(rawPos.benchLiquidity),
            idle0: BigInt(rawPos.idle0),
            idle1: BigInt(rawPos.idle1),
            rails: {
              minWidth: Number(rawPos.rails.minWidth),
              maxWidth: Number(rawPos.rails.maxWidth),
              maxDrift: Number(rawPos.rails.maxDrift),
              maxMovesPerDay: Number(rawPos.rails.maxMovesPerDay),
              minDeployedBps: Number(rawPos.rails.minDeployedBps),
              maxTwapDeviation: Number(rawPos.rails.maxTwapDeviation),
            },
            autoRebalance: Boolean(autoFlag),
            actualValue: perfRes ? BigInt(perfRes[0]) : null,
            benchValue: perfRes ? BigInt(perfRes[1]) : null,
            author: stratRes ? stratRes[0] : zeroAddress,
            perfFeeBps: stratRes ? Number(stratRes[1]) : 0,
            preview: previewRes,
          };
        }),
      );

      const pinnedOrder = new Map(pinnedIds.map((pid, idx) => [pid, idx]));
      const validPositions = hydrated.filter(
        (p): p is HydratedPosition => p !== null,
      );

      validPositions.sort((a, b) => {
        const aPin = pinnedOrder.get(a.id);
        const bPin = pinnedOrder.get(b.id);
        if (aPin !== undefined && bPin !== undefined) return aPin - bPin;
        if (aPin !== undefined) return -1;
        if (bPin !== undefined) return 1;

        if (showingDemoFallback) {
          // Put live outperforming auto-rebalanced positions (e.g. #2 TrailingRange) first.
          const aExcess =
            (a.actualValue ?? 0n) > (a.benchValue ?? 0n)
              ? (a.actualValue ?? 0n) - (a.benchValue ?? 0n)
              : 0n;
          const bExcess =
            (b.actualValue ?? 0n) > (b.benchValue ?? 0n)
              ? (b.actualValue ?? 0n) - (b.benchValue ?? 0n)
              : 0n;
          if (aExcess !== bExcess) return aExcess > bExcess ? -1 : 1;
          if (a.autoRebalance !== b.autoRebalance) return a.autoRebalance ? -1 : 1;
          return a.id < b.id ? -1 : 1;
        }

        return a.id < b.id ? 1 : -1;
      });

      return { positions: validPositions, seededPills, showingDemoFallback };
    },
  });

  // Author performance fees owed to connected account
  const authorFeesQuery = useQuery({
    queryKey: [
      'author-fees',
      manifest.chainId,
      manifest.rpcUrl,
      manifest.leashHook,
      manifest.demoPool.currency0,
      manifest.demoPool.currency1,
      address,
      refreshNonce,
    ],
    enabled: isReady && Boolean(address),
    staleTime: 5_000,
    queryFn: async () => {
      if (!address) return { owed0: 0n, owed1: 0n };
      const [owed0, owed1] = await Promise.all([
        publicClient.readContract({
          address: manifest.leashHook,
          abi: leashHookAbi,
          functionName: 'owed',
          args: [address, manifest.demoPool.currency0],
        }),
        publicClient.readContract({
          address: manifest.leashHook,
          abi: leashHookAbi,
          functionName: 'owed',
          args: [address, manifest.demoPool.currency1],
        }),
      ]);
      return { owed0: BigInt(owed0), owed1: BigInt(owed1) };
    },
  });

  const runTx = async (
    key: string,
    label: string,
    fn: () => Promise<`0x${string}`>,
  ) => {
    setActionError(null);
    setActionStatus(null);
    if (!isConnected || !address) {
      setActionError('Connect your wallet to submit on-chain actions.');
      return false;
    }
    if (wrongNetwork) {
      setActionError(`Switch your wallet to ${manifest.network} (${manifest.chainId}) first.`);
      return false;
    }
    setBusyKey(key);
    try {
      setActionStatus(`${label}…`);
      const hash = await fn();
      setActionStatus(`Confirming ${label}…`);
      await publicClient.waitForTransactionReceipt({ hash });
      setActionStatus(`${label} confirmed.`);
      await Promise.all([positionsQuery.refetch(), authorFeesQuery.refetch()]);
      onMutated();
      return true;
    } catch (err) {
      setActionError(decodeContractError(err));
      setActionStatus(null);
      return false;
    } finally {
      setBusyKey(null);
    }
  };

  const handleLookupSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = lookupInput.trim();
    if (!/^\d+$/.test(cleaned)) {
      setLookupError('Enter a positive integer Position ID (e.g. 1).');
      return;
    }
    const id = BigInt(cleaned);
    if (id <= 0n) {
      setLookupError('Position IDs start at 1.');
      return;
    }
    setLookupError(null);
    setPinnedIds((prev) => (prev.some((p) => p === id) ? prev : [id, ...prev]));
    setLookupInput('');
  };

  const editValidation = useMemo(() => {
    if (!editingPos || !editRails) return {};
    return validateGuardrailsAndRange(
      editRails,
      spacing,
      editingPos.tickLower,
      editingPos.tickUpper,
    );
  }, [editingPos, editRails, spacing]);

  const handleSaveGuardrails = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPos || !editRails) return;
    if (hasValidationErrors(editValidation)) {
      const firstInvalid = editFormRef.current?.querySelector<HTMLElement>(
        '[aria-invalid="true"]',
      );
      firstInvalid?.focus();
      return;
    }

    const ok = await runTx(
      `rails-${editingPos.id}`,
      `Updating guardrails on Position #${editingPos.id}`,
      () =>
        writeContractAsync({
          chainId: manifest.chainId,
          address: manifest.leashHook,
          abi: leashHookAbi,
          functionName: 'setGuardrails',
          args: [editingPos.id, editRails],
        }),
    );
    if (ok) setEditingPos(null);
  };

  const handleConfirmMigrate = async (e: FormEvent) => {
    e.preventDefault();
    if (!migratingPos) return;
    const targetAddr = manifest.strategies[migrateTarget];
    if (!isNonZeroAddress(targetAddr)) return;

    const ok = await runTx(
      `migrate-${migratingPos.id}`,
      `Migrating Position #${migratingPos.id} to ${STRATEGY_META[migrateTarget].shortName}`,
      () =>
        writeContractAsync({
          chainId: manifest.chainId,
          address: manifest.leashHook,
          abi: leashHookAbi,
          functionName: 'migrate',
          args: [migratingPos.id, targetAddr],
        }),
    );
    if (ok) setMigratingPos(null);
  };

  const handleConfirmWithdraw = async () => {
    if (!withdrawingPos) return;
    const ok = await runTx(
      `withdraw-${withdrawingPos.id}`,
      `Withdrawing Position #${withdrawingPos.id}`,
      () =>
        writeContractAsync({
          chainId: manifest.chainId,
          address: manifest.leashHook,
          abi: leashHookAbi,
          functionName: 'withdraw',
          args: [withdrawingPos.id],
        }),
    );
    if (ok) setWithdrawingPos(null);
  };

  const positions = positionsQuery.data?.positions ?? [];
  const seededPills = positionsQuery.data?.seededPills ?? [];
  const showingDemoFallback = positionsQuery.data?.showingDemoFallback ?? false;
  const currentUtcDay = Math.floor(Date.now() / 86_400_000);

  const quickSeededIds = useMemo(() => {
    const count = nextId && nextId > 1n ? Math.min(Number(nextId - 1n), 5) : 0;
    return Array.from({ length: count }, (_, i) => BigInt(i + 1));
  }, [nextId]);

  const togglePinnedId = (id: bigint) => {
    setPinnedIds((prev) =>
      prev.some((p) => p === id) ? prev.filter((p) => p !== id) : [id, ...prev],
    );
  };

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-border-subtle bg-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Layers className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold tracking-tight text-ink-primary">
                Positions &amp; Live Sentinel Benchmarks
              </h2>
              {positionsQuery.data ? (
                <span className="rounded bg-panel-elevated px-1.5 py-0.5 font-numeric text-[10px] text-ink-secondary">
                  {positions.length} shown
                </span>
              ) : null}
              {showingDemoFallback ? (
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-numeric text-[10px] font-medium text-emerald-300">
                  LIVE SEEDED POOL
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Read directly from on-chain <code className="font-numeric text-[11px] text-ink-primary">getPosition(1..nextId)</code> — zero unbounded log scans. Anyone can call <code className="font-numeric text-[11px] text-ink-primary">poke(id)</code>.
            </p>
          </div>

          {/* Direct Position ID Lookup */}
          <search className="w-full sm:w-auto">
            <form
              onSubmit={handleLookupSubmit}
              noValidate
              aria-label="Inspect position by ID"
              className="flex items-center gap-1.5"
            >
              <label htmlFor={`${idPrefix}-lookup`} className="visually-hidden">
                Inspect position by ID
              </label>
              <input
                id={`${idPrefix}-lookup`}
                name="positionId"
                type="text"
                inputMode="numeric"
                pattern="\d+"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="search"
                placeholder="Inspect ID #"
                value={lookupInput}
                aria-invalid={Boolean(lookupError)}
                aria-describedby={lookupError ? `${idPrefix}-lookup-err` : undefined}
                onChange={(e) => {
                  setLookupInput(e.target.value);
                  if (lookupError) setLookupError(null);
                }}
                className="w-44 min-w-[10.5rem] max-w-full flex-1 rounded-md border border-border-subtle bg-canvas px-3 py-1.5 font-numeric text-xs text-ink-primary placeholder:text-ink-muted focus:border-cyan-400 sm:flex-initial"
              />
              <button
                type="submit"
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border-subtle bg-panel-elevated px-2.5 py-1.5 text-xs font-medium text-ink-primary transition hover:border-border-strong"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Lookup</span>
              </button>
            </form>
            {lookupError ? (
              <p
                id={`${idPrefix}-lookup-err`}
                role="alert"
                className="mt-1 text-[11px] text-rose-300"
              >
                {lookupError}
              </p>
            ) : null}
          </search>
        </div>

        {/* Quick 1-click inspection pills for live seeded positions */}
        {seededPills.length > 0 || quickSeededIds.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-ink-muted">Live Positions:</span>
            {seededPills.length > 0
              ? seededPills.map((pill) => {
                  const pinned = pinnedIds.some((p) => p === pill.id);
                  const pillMeta = getStrategyMetaByAddress(
                    pill.strategy,
                    strategyLookup,
                  );
                  return (
                    <button
                      key={pill.id.toString()}
                      type="button"
                      aria-pressed={pinned}
                      onClick={() => togglePinnedId(pill.id)}
                      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-numeric transition ${
                        pinned
                          ? 'border-cyan-500/55 bg-cyan-500/15 text-cyan-200'
                          : 'border-border-subtle bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink-primary'
                      }`}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: pillMeta.dotColor }}
                        aria-hidden="true"
                      />
                      <span>
                        <span className="visually-hidden">Inspect Position </span>#
                        {pill.id.toString()} {pillMeta.shortName}
                      </span>
                      {pill.autoRebalance ? (
                        <span className="rounded bg-emerald-500/15 px-1 py-px text-[9px] font-semibold text-emerald-300">
                          AUTO
                        </span>
                      ) : null}
                    </button>
                  );
                })
              : quickSeededIds.map((id) => {
                  const pinned = pinnedIds.some((p) => p === id);
                  return (
                    <button
                      key={id.toString()}
                      type="button"
                      aria-pressed={pinned}
                      onClick={() => togglePinnedId(id)}
                      className={`rounded border px-2 py-0.5 font-numeric transition ${
                        pinned
                          ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                          : 'border-border-subtle bg-canvas text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      <span className="visually-hidden">Inspect Position </span>#
                      {id.toString()}
                    </button>
                  );
                })}
            {pinnedIds.length > 0 ? (
              <button
                type="button"
                onClick={() => setPinnedIds([])}
                className="ml-1 text-[11px] text-ink-muted underline decoration-border-strong underline-offset-2 transition hover:text-ink-primary"
              >
                Reset pin
              </button>
            ) : null}
          </div>
        ) : null}

        {/* Status / Error Live Regions (mounted persistently for reliable screen reader output) */}
        <div role="status" aria-live="polite" aria-atomic="true">
          {actionStatus ? (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>{actionStatus}</span>
            </div>
          ) : null}
        </div>

        <div role="alert" aria-atomic="true">
          {actionError ? (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{actionError}</span>
            </div>
          ) : null}
        </div>

        {/* Positions List */}
        <div className="mt-4 space-y-3">
          {!isReady ? (
            <div className="rounded-lg border border-dashed border-border-subtle bg-canvas/60 px-4 py-8 text-center text-xs text-ink-secondary">
              Switch to a deployed network to discover and manage positions.
            </div>
          ) : (nextId === null || positionsQuery.isLoading) && positions.length === 0 ? (
            <div className="h-36 animate-pulse rounded-lg border border-border-subtle bg-panel-elevated/60" />
          ) : positions.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border-subtle bg-canvas/60 px-4 py-8 text-center text-xs text-ink-secondary">
              No active positions found for this wallet yet. Open a position on the left or inspect any existing Position ID above.
            </div>
          ) : (
            positions.map((pos) => {
              const meta = getStrategyMetaByAddress(pos.strategy, strategyLookup);
              const isOwner =
                Boolean(address) &&
                pos.owner.toLowerCase() === address!.toLowerCase();

              const actual = pos.actualValue ?? 0n;
              const bench = pos.benchValue ?? 0n;
              const delta = computeValueDelta(actual, bench);
              const excess = actual > bench + 4n ? actual - bench : 0n;
              const estAuthorFee =
                excess > 0n ? (excess * BigInt(pos.perfFeeBps)) / 10_000n : 0n;
              const hasRebalanced =
                pos.tickLower !== pos.benchLower || pos.tickUpper !== pos.benchUpper;
              const strategyUrl = explorerAddressUrl(
                manifest.explorerUrl,
                pos.strategy,
              );
              const ownerUrl = explorerAddressUrl(manifest.explorerUrl, pos.owner);
              const isSameUtcDay = pos.lastMoveDay === currentUtcDay;

              return (
                <article
                  key={pos.id.toString()}
                  className={`rounded-lg border p-4 ${
                    hasRebalanced && delta.sign === 'pos'
                      ? 'border-emerald-500/40 bg-emerald-500/[0.04]'
                      : 'border-border-subtle bg-panel-elevated/65'
                  }`}
                >
                  {/* Top Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle/80 pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-numeric text-sm font-bold text-ink-primary">
                        Position #{pos.id.toString()}
                      </span>
                      {strategyUrl ? (
                        <a
                          href={strategyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-numeric text-[10px] font-semibold transition hover:brightness-110 ${meta.accentClass}`}
                        >
                          <span>{meta.name}</span>
                          <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <span
                          className={`rounded border px-2 py-0.5 font-numeric text-[10px] font-semibold ${meta.accentClass}`}
                        >
                          {meta.name}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-numeric text-[10px] font-semibold ${
                          pos.autoRebalance
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-border-subtle bg-canvas text-ink-secondary'
                        }`}
                      >
                        <Cpu className="h-3 w-3" aria-hidden="true" />
                        {pos.autoRebalance ? 'AUTO-REBALANCE ON' : 'MANUAL POKE'}
                      </span>
                      {isOwner ? (
                        <span className="rounded bg-canvas px-2 py-0.5 font-numeric text-[10px] text-ink-muted">
                          Owner: YOU
                        </span>
                      ) : ownerUrl ? (
                        <a
                          href={ownerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded bg-canvas px-2 py-0.5 font-numeric text-[10px] text-ink-muted transition hover:text-cyan-300"
                        >
                          <span>Owner: {shortAddress(pos.owner)}</span>
                          <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="rounded bg-canvas px-2 py-0.5 font-numeric text-[10px] text-ink-muted">
                          Owner: {shortAddress(pos.owner)}
                        </span>
                      )}
                    </div>

                    {/* previewPoke live status */}
                    <div>
                      {pos.preview.status === 'ready' && pos.preview.move && pos.preview.allowed ? (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-400/50 bg-emerald-400/15 px-2 py-0.5 font-numeric text-[10px] font-semibold text-emerald-200">
                          <Zap className="h-3 w-3" aria-hidden="true" />
                          POKE READY → [{formatTick(pos.preview.newLower)},{' '}
                          {formatTick(pos.preview.newUpper)}]
                        </span>
                      ) : pos.preview.status === 'ready' && pos.preview.move ? (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-500/45 bg-amber-500/10 px-2 py-0.5 font-numeric text-[10px] font-semibold text-amber-200">
                          PROPOSED [{formatTick(pos.preview.newLower)},{' '}
                          {formatTick(pos.preview.newUpper)}] · BLOCKED BY RAILS
                        </span>
                      ) : pos.preview.status === 'no_closed_block' ? (
                        <span className="rounded border border-border-subtle bg-canvas px-2 py-0.5 font-numeric text-[10px] text-ink-muted">
                          WAITING FOR CLOSED BLOCK
                        </span>
                      ) : (
                        <span className="rounded border border-border-subtle bg-canvas px-2 py-0.5 font-numeric text-[10px] text-ink-secondary">
                          {hasRebalanced
                            ? 'KEEPERLESS REBALANCED · IN POSITION'
                            : 'PREVIEW: NO MOVE NEEDED'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Metrics Grid */}
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div>
                      <dt className="text-[11px] text-ink-muted">Current Range</dt>
                      <dd className="mt-0.5 font-numeric font-semibold text-ink-primary">
                        [{formatTick(pos.tickLower)}, {formatTick(pos.tickUpper)}]
                      </dd>
                      <dd className="font-numeric text-[10px] text-ink-muted">
                        {isSameUtcDay
                          ? `Moves today: ${pos.movesToday}/${pos.rails.maxMovesPerDay}`
                          : pos.movesToday > 0
                            ? `Moves: 0/${pos.rails.maxMovesPerDay} today (${pos.movesToday} prior)`
                            : `Moves today: 0/${pos.rails.maxMovesPerDay}`}
                      </dd>
                    </div>

                    <div>
                      <dt className="text-[11px] text-ink-muted">Sentinel Benchmark</dt>
                      <dd className="mt-0.5 font-numeric font-medium text-ink-secondary">
                        [{formatTick(pos.benchLower)}, {formatTick(pos.benchUpper)}]
                      </dd>
                      <dd className="font-numeric text-[10px] text-ink-muted">
                        Idle: {formatTokenAmount(pos.idle0, 18, 2)} {token0Symbol} ·{' '}
                        {formatTokenAmount(pos.idle1, 18, 2)} {token1Symbol}
                      </dd>
                    </div>

                    <div>
                      <dt className="text-[11px] text-ink-muted">
                        TWAP Value vs Benchmark ({token1Symbol})
                      </dt>
                      <dd className="mt-0.5 font-numeric font-semibold text-ink-primary">
                        {formatTokenAmount(actual, 18, 4)}{' '}
                        <span className="text-ink-muted">/</span>{' '}
                        <span className="text-ink-secondary">
                          {formatTokenAmount(bench, 18, 4)}
                        </span>
                      </dd>
                      <dd
                        className={`font-numeric text-[11px] font-semibold ${
                          delta.sign === 'pos'
                            ? 'text-emerald-300'
                            : delta.sign === 'neg'
                              ? 'text-rose-300'
                              : 'text-ink-secondary'
                        }`}
                      >
                        {delta.pctText} ({delta.bpsText})
                      </dd>
                    </div>

                    <div>
                      <dt className="text-[11px] text-ink-muted">
                        Est. Excess &amp; Author Fee ({formatBpsPercent(pos.perfFeeBps)})
                      </dt>
                      <dd className="mt-0.5 font-numeric font-semibold text-emerald-300">
                        +{formatTokenAmount(excess, 18, 5)} {token1Symbol}
                      </dd>
                      <dd className="font-numeric text-[10px] text-ink-secondary">
                        Fee: {formatTokenAmount(estAuthorFee, 18, 5)} {token1Symbol}
                      </dd>
                    </div>
                  </dl>

                  {/* Guardrail Summary Strip */}
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border-subtle/70 bg-canvas/60 px-2.5 py-1.5 font-numeric text-[10px] text-ink-secondary">
                    <span>width [{pos.rails.minWidth}, {pos.rails.maxWidth}]</span>
                    <span>maxDrift {pos.rails.maxDrift}</span>
                    <span>minDeployed {formatBpsPercent(pos.rails.minDeployedBps)}</span>
                    <span>
                      maxTwapDev{' '}
                      {pos.rails.maxTwapDeviation === 0
                        ? 'OFF'
                        : `±${pos.rails.maxTwapDeviation}`}
                    </span>
                  </div>

                  {/* 1-Click Actions */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        runTx(
                          `poke-${pos.id}`,
                          `Poking Position #${pos.id}`,
                          () =>
                            writeContractAsync({
                              chainId: manifest.chainId,
                              address: manifest.leashHook,
                              abi: leashHookAbi,
                              functionName: 'poke',
                              args: [pos.id],
                            }),
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                        pos.preview.status === 'ready' &&
                        pos.preview.move &&
                        pos.preview.allowed
                          ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                          : 'border border-border-strong bg-panel text-ink-primary hover:bg-panel-hover'
                      }`}
                    >
                      {busyKey === `poke-${pos.id}` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Poke #{pos.id.toString()}</span>
                    </button>

                    {isOwner ? (
                      <>
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() =>
                            runTx(
                              `auto-${pos.id}`,
                              `${pos.autoRebalance ? 'Disabling' : 'Enabling'} auto-rebalance on #${pos.id}`,
                              () =>
                                writeContractAsync({
                                  chainId: manifest.chainId,
                                  address: manifest.leashHook,
                                  abi: leashHookAbi,
                                  functionName: 'setAutoRebalance',
                                  args: [pos.id, !pos.autoRebalance],
                                }),
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink-primary transition hover:border-emerald-500/50 disabled:opacity-50"
                        >
                          <Cpu className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                          <span>
                            {pos.autoRebalance ? 'Disable Auto' : 'Enable Auto'}
                            <span className="visually-hidden">
                              {' '}
                              for Position #{pos.id.toString()}
                            </span>
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => {
                            setEditingPos(pos);
                            setEditRails({ ...pos.rails });
                          }}
                          className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink-primary transition hover:border-border-strong disabled:opacity-50"
                        >
                          <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Guardrails
                            <span className="visually-hidden">
                              {' '}
                              for Position #{pos.id.toString()}
                            </span>
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => {
                            setMigratingPos(pos);
                            const currentKey = meta.key;
                            const nextKey =
                              STRATEGY_ORDER.find((k) => k !== currentKey) ??
                              'volatility';
                            setMigrateTarget(nextKey);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink-primary transition hover:border-cyan-500/50 disabled:opacity-50"
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                          <span>
                            Migrate
                            <span className="visually-hidden">
                              {' '}
                              Position #{pos.id.toString()}
                            </span>
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => setWithdrawingPos(pos)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Withdraw
                            <span className="visually-hidden">
                              {' '}
                              Position #{pos.id.toString()}
                            </span>
                          </span>
                        </button>
                      </>
                    ) : null}
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>

      {/* Author Performance Fee Claim Card */}
      <div className="rounded-xl border border-border-subtle bg-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold tracking-tight text-ink-primary">
                Strategy Author Fee Vault
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Accrued performance fees (<code className="font-numeric text-[11px] text-ink-primary">LeashHook.owed(account, currency)</code>) paid only when settled positions beat their passive sentinel benchmark.
            </p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(
            [
              {
                label: token0Symbol,
                currency: manifest.demoPool.currency0,
                amount: authorFeesQuery.data?.owed0 ?? 0n,
              },
              {
                label: token1Symbol,
                currency: manifest.demoPool.currency1,
                amount: authorFeesQuery.data?.owed1 ?? 0n,
              },
            ] as const
          ).map((item) => (
            <div
              key={item.label}
              className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-canvas/70 px-3.5 py-3"
            >
              <div>
                <div className="text-[11px] uppercase tracking-wider text-ink-muted">
                  Claimable {item.label}
                </div>
                <div className="mt-0.5 font-numeric text-base font-semibold text-ink-primary">
                  {isConnected
                    ? formatTokenAmount(item.amount, 18, 6)
                    : 'Connect wallet'}
                </div>
              </div>
              <button
                type="button"
                disabled={
                  !isReady ||
                  !isConnected ||
                  wrongNetwork ||
                  item.amount === 0n ||
                  Boolean(busyKey)
                }
                onClick={() =>
                  runTx(`claim-${item.label}`, `Claiming ${item.label} author fees`, () =>
                    writeContractAsync({
                      chainId: manifest.chainId,
                      address: manifest.leashHook,
                      abi: leashHookAbi,
                      functionName: 'claim',
                      args: [item.currency],
                    }),
                  )
                }
                className="rounded-md bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-300 disabled:bg-panel-elevated disabled:text-ink-muted"
              >
                {busyKey === `claim-${item.label}` ? 'Claiming…' : `Claim ${item.label}`}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Edit Guardrails Modal */}
      <ModalDialog
        open={Boolean(editingPos && editRails)}
        onClose={() => setEditingPos(null)}
        title={
          editingPos
            ? `Update Guardrails · Position #${editingPos.id.toString()}`
            : 'Update Guardrails'
        }
        subtitle={
          editingPos
            ? `Current range [${formatTick(editingPos.tickLower)}, ${formatTick(editingPos.tickUpper)}] (width ${editingPos.tickUpper - editingPos.tickLower}) must fit within [minWidth, maxWidth].`
            : undefined
        }
      >
        {editingPos && editRails ? (
          <form
            ref={editFormRef}
            onSubmit={handleSaveGuardrails}
            noValidate
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  ['minWidth', 'minWidth', spacing, spacing, MAX_INT24],
                  ['maxWidth', 'maxWidth', spacing, spacing, MAX_INT24],
                  ['maxDrift', 'maxDrift', spacing, 0, MAX_INT24],
                  ['maxMovesPerDay', 'maxMovesPerDay', 1, 0, MAX_UINT16],
                  ['minDeployedBps', 'minDeployedBps', 100, 0, 10_000],
                  ['maxTwapDeviation', 'maxTwapDeviation', 20, 0, MAX_INT24],
                ] as const
              ).map(([field, label, step, min, max]) => {
                const inputId = `${idPrefix}-edit-${field}`;
                const errId = `${inputId}-err`;
                const fieldErr = editValidation[field];
                return (
                  <div key={field} className="flex min-w-0 flex-col gap-1">
                    <label htmlFor={inputId} className="text-xs text-ink-secondary">
                      {label}
                    </label>
                    <input
                      id={inputId}
                      name={field}
                      type="number"
                      min={min}
                      max={max}
                      step={step}
                      value={editRails[field]}
                      aria-invalid={Boolean(fieldErr)}
                      aria-describedby={fieldErr ? errId : undefined}
                      onChange={(e) =>
                        setEditRails((prev) =>
                          prev ? { ...prev, [field]: Number(e.target.value) } : prev,
                        )
                      }
                      className="w-full min-w-0 rounded-md border border-border-subtle bg-canvas px-2.5 py-1.5 font-numeric text-xs text-ink-primary"
                    />
                    {fieldErr ? (
                      <span id={errId} className="text-[10px] text-rose-300">
                        {fieldErr}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {hasValidationErrors(editValidation) ? (
              <p role="alert" className="text-xs text-rose-300">
                {firstValidationError(editValidation) ??
                  'Guardrails violate GuardrailsLib constraints.'}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
              <button
                type="button"
                onClick={() => setEditingPos(null)}
                className="rounded-md border border-border-subtle px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(busyKey)}
                className="rounded-md bg-emerald-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50"
              >
                Save Guardrails
              </button>
            </div>
          </form>
        ) : null}
      </ModalDialog>

      {/* Migrate Strategy Modal */}
      <ModalDialog
        open={Boolean(migratingPos)}
        onClose={() => setMigratingPos(null)}
        title={
          migratingPos
            ? `Migrate Strategy · Position #${migratingPos.id.toString()}`
            : 'Migrate Strategy'
        }
        subtitle="Crystallizes the outgoing strategy against its sentinel benchmark (paying any performance fee on excess value) and rebases a fresh sentinel for the incoming strategy."
      >
        {migratingPos ? (
          <form onSubmit={handleConfirmMigrate} className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-ink-secondary">
                Choose new strategy
              </legend>
              {STRATEGY_ORDER.map((key) => {
                const meta = STRATEGY_META[key];
                const radioId = `${idPrefix}-mig-${key}`;
                const isCurrent =
                  manifest.strategies[key].toLowerCase() ===
                  migratingPos.strategy.toLowerCase();
                return (
                  <label
                    key={key}
                    htmlFor={radioId}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 ${
                      migrateTarget === key
                        ? 'border-cyan-400/60 bg-cyan-500/10'
                        : 'border-border-subtle bg-canvas'
                    }`}
                  >
                    <input
                      id={radioId}
                      type="radio"
                      name="migrateStrategy"
                      value={key}
                      checked={migrateTarget === key}
                      onChange={() => setMigrateTarget(key)}
                      className="mt-0.5 h-4 w-4 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-ink-primary">
                        <span>{meta.name}</span>
                        {isCurrent ? (
                          <span className="rounded border border-border-strong bg-panel-elevated px-1.5 py-0.5 font-numeric text-[10px] font-medium text-ink-secondary">
                            CURRENT
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-ink-secondary">
                        {meta.tagline}
                      </div>
                    </div>
                  </label>
                );
              })}
            </fieldset>

            <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
              <button
                type="button"
                onClick={() => setMigratingPos(null)}
                className="rounded-md border border-border-subtle px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(busyKey)}
                className="rounded-md bg-cyan-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50"
              >
                Crystallize &amp; Migrate
              </button>
            </div>
          </form>
        ) : null}
      </ModalDialog>

      {/* Withdraw Confirmation Modal (autofocus on safe Cancel action per dialog guide) */}
      <ModalDialog
        open={Boolean(withdrawingPos)}
        onClose={() => setWithdrawingPos(null)}
        title={
          withdrawingPos
            ? `Withdraw Position #${withdrawingPos.id.toString()}?`
            : 'Withdraw Position'
        }
        subtitle="Closes liquidity and sentinel benchmark, settles any earned author performance fee, and returns all remaining principal + fees to your wallet."
      >
        {withdrawingPos ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-border-subtle bg-canvas p-3 font-numeric text-xs text-ink-secondary">
              <div>
                Range: [{formatTick(withdrawingPos.tickLower)},{' '}
                {formatTick(withdrawingPos.tickUpper)}]
              </div>
              <div className="mt-1">
                Est. Value:{' '}
                <span className="text-ink-primary">
                  {formatTokenAmount(withdrawingPos.actualValue ?? 0n, 18, 4)}{' '}
                  {token1Symbol}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setWithdrawingPos(null)}
                className="rounded-md border border-border-strong bg-panel-elevated px-3.5 py-1.5 text-xs font-semibold text-ink-primary hover:bg-panel-hover"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(busyKey)}
                onClick={handleConfirmWithdraw}
                className="rounded-md bg-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-400 disabled:opacity-50"
              >
                {busyKey === `withdraw-${withdrawingPos.id}`
                  ? 'Withdrawing…'
                  : 'Crystallize & Withdraw'}
              </button>
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </section>
  );
}
