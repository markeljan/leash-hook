import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Coins,
  Cpu,
  Droplets,
  Loader2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  maxUint256,
  parseUnits,
  zeroAddress,
  type PublicClient,
} from 'viem';
import { useAccount, useWriteContract } from 'wagmi';
import { demoErc20Abi, leashHookAbi } from '../generated/abis';
import type { DeploymentManifest } from '../generated/deployments';
import type { PoolKeyStruct } from '../hooks/useActiveNetwork';
import {
  DEFAULT_GUARDRAILS,
  firstValidationError,
  hasValidationErrors,
  MAX_INT24,
  MAX_UINT16,
  maxUsableTick,
  minUsableTick,
  validateGuardrailsAndRange,
  type GuardrailsConfig,
} from '../lib/guardrails';
import {
  decodeContractError,
  formatBpsPercent,
  formatTokenAmount,
  isNonZeroAddress,
} from '../lib/format';
import {
  STRATEGY_META,
  STRATEGY_ORDER,
  type StrategyKey,
} from '../lib/strategies';

interface DepositFormProps {
  publicClient: PublicClient;
  manifest: DeploymentManifest;
  poolKey: PoolKeyStruct;
  isReady: boolean;
  externalPreset: {
    rails: GuardrailsConfig;
    tickLower: number;
    tickUpper: number;
    version: number;
  } | null;
  onDeposited: () => void;
}

const FAUCET_AMOUNT = parseUnits('1000', 18);

export function DepositForm({
  publicClient,
  manifest,
  poolKey,
  isReady,
  externalPreset,
  onDeposited,
}: DepositFormProps) {
  const idPrefix = useId();
  const headingId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const { address, isConnected, chainId: walletChainId } = useAccount();
  const { writeContractAsync } = useWriteContract();

  const [strategyKey, setStrategyKey] = useState<StrategyKey>('trailing');
  const [tickLower, setTickLower] = useState(-120);
  const [tickUpper, setTickUpper] = useState(120);
  const [rails, setRails] = useState<GuardrailsConfig>(DEFAULT_GUARDRAILS);
  const [autoRebalance, setAutoRebalance] = useState(true);
  const [amount0Input, setAmount0Input] = useState('10');
  const [amount1Input, setAmount1Input] = useState('10');
  const [touched, setTouched] = useState(false);

  const [txStatus, setTxStatus] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isMinting, setIsMinting] = useState(false);

  useEffect(() => {
    setTxStatus(null);
    setTxError(null);
    setTouched(false);
  }, [manifest.chainId, manifest.leashHook]);

  useEffect(() => {
    if (!externalPreset) return;
    setRails(externalPreset.rails);
    setTickLower(externalPreset.tickLower);
    setTickUpper(externalPreset.tickUpper);
  }, [externalPreset]);

  const spacing = manifest.demoPool.tickSpacing || 60;
  const minUsable = minUsableTick(spacing);
  const maxUsable = maxUsableTick(spacing);
  const isNative0 = manifest.demoPool.currency0.toLowerCase() === zeroAddress;
  const wrongNetwork = isConnected && walletChainId !== manifest.chainId;

  const balancesQuery = useQuery({
    queryKey: [
      'deposit-balances',
      manifest.chainId,
      manifest.rpcUrl,
      manifest.leashHook,
      manifest.demoPool.currency0,
      manifest.demoPool.currency1,
      address,
    ],
    enabled:
      isReady &&
      Boolean(address) &&
      isNonZeroAddress(manifest.demoPool.currency1),
    staleTime: 4_000,
    queryFn: async () => {
      if (!address) return null;
      const [bal0, bal1, allow0, allow1] = await Promise.all([
        isNative0
          ? publicClient.getBalance({ address })
          : publicClient.readContract({
              address: manifest.demoPool.currency0,
              abi: demoErc20Abi,
              functionName: 'balanceOf',
              args: [address],
            }),
        publicClient.readContract({
          address: manifest.demoPool.currency1,
          abi: demoErc20Abi,
          functionName: 'balanceOf',
          args: [address],
        }),
        isNative0
          ? Promise.resolve(maxUint256)
          : publicClient.readContract({
              address: manifest.demoPool.currency0,
              abi: demoErc20Abi,
              functionName: 'allowance',
              args: [address, manifest.leashHook],
            }),
        publicClient.readContract({
          address: manifest.demoPool.currency1,
          abi: demoErc20Abi,
          functionName: 'allowance',
          args: [address, manifest.leashHook],
        }),
      ]);
      return {
        bal0: BigInt(bal0),
        bal1: BigInt(bal1),
        allow0: BigInt(allow0),
        allow1: BigInt(allow1),
      };
    },
  });

  const validation = useMemo(
    () => validateGuardrailsAndRange(rails, spacing, tickLower, tickUpper),
    [rails, spacing, tickLower, tickUpper],
  );

  const parsedAmounts = useMemo(() => {
    try {
      const a0 = amount0Input.trim() ? parseUnits(amount0Input.trim(), 18) : 0n;
      const a1 = amount1Input.trim() ? parseUnits(amount1Input.trim(), 18) : 0n;
      if (a0 < 0n || a1 < 0n || (a0 === 0n && a1 === 0n)) {
        return { error: 'Enter a positive deposit amount for at least one token.' };
      }
      return { amount0: a0, amount1: a1, error: null as string | null };
    } catch {
      return { error: 'Invalid token amount format.' };
    }
  }, [amount0Input, amount1Input]);

  const needsApprove0 =
    !isNative0 &&
    parsedAmounts.amount0 !== undefined &&
    balancesQuery.data !== undefined &&
    balancesQuery.data !== null &&
    balancesQuery.data.allow0 < parsedAmounts.amount0;

  const needsApprove1 =
    parsedAmounts.amount1 !== undefined &&
    balancesQuery.data !== undefined &&
    balancesQuery.data !== null &&
    balancesQuery.data.allow1 < parsedAmounts.amount1;

  const handleMintFaucet = async () => {
    if (!address || !isReady || wrongNetwork) return;
    setTxError(null);
    setTxStatus(null);
    setIsMinting(true);
    try {
      if (!isNative0 && isNonZeroAddress(manifest.demoPool.currency0)) {
        setTxStatus(`Minting 1,000 ${manifest.demoPool.token0Symbol}…`);
        const h0 = await writeContractAsync({
          chainId: manifest.chainId,
          address: manifest.demoPool.currency0,
          abi: demoErc20Abi,
          functionName: 'mint',
          args: [address, FAUCET_AMOUNT],
        });
        await publicClient.waitForTransactionReceipt({ hash: h0 });
      }
      if (isNonZeroAddress(manifest.demoPool.currency1)) {
        setTxStatus(`Minting 1,000 ${manifest.demoPool.token1Symbol}…`);
        const h1 = await writeContractAsync({
          chainId: manifest.chainId,
          address: manifest.demoPool.currency1,
          abi: demoErc20Abi,
          functionName: 'mint',
          args: [address, FAUCET_AMOUNT],
        });
        await publicClient.waitForTransactionReceipt({ hash: h1 });
      }
      await balancesQuery.refetch();
      setTxStatus(
        `Minted 1,000 ${manifest.demoPool.token0Symbol} & 1,000 ${manifest.demoPool.token1Symbol}.`,
      );
    } catch (err) {
      setTxError(decodeContractError(err));
      setTxStatus(null);
    } finally {
      setIsMinting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setTxError(null);
    setTxStatus(null);

    if (!isConnected || !address) {
      setTxError('Connect your wallet to open a Leash position.');
      return;
    }
    if (wrongNetwork) {
      setTxError(`Switch your wallet network to ${manifest.network} (${manifest.chainId}) first.`);
      return;
    }
    if (!isReady) {
      setTxError('Contracts are not deployed on the selected network.');
      return;
    }
    if (hasValidationErrors(validation)) {
      setTxError(
        firstValidationError(validation) ??
          'Fix guardrail validation errors before depositing.',
      );
      window.requestAnimationFrame(() => {
        const firstInvalid = formRef.current?.querySelector<HTMLElement>(
          '[aria-invalid="true"]',
        );
        firstInvalid?.focus();
      });
      return;
    }
    if (parsedAmounts.error || parsedAmounts.amount0 === undefined || parsedAmounts.amount1 === undefined) {
      setTxError(parsedAmounts.error ?? 'Invalid amounts.');
      window.requestAnimationFrame(() => {
        document.getElementById(`${idPrefix}-amt0`)?.focus();
      });
      return;
    }

    const strategyAddress = manifest.strategies[strategyKey];
    if (!isNonZeroAddress(strategyAddress)) {
      setTxError('Selected strategy address is not configured.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { amount0, amount1 } = parsedAmounts;
      const latestAllowances = await balancesQuery.refetch();
      const allow0 = latestAllowances.data?.allow0 ?? 0n;
      const allow1 = latestAllowances.data?.allow1 ?? 0n;

      if (!isNative0 && amount0 > 0n && allow0 < amount0) {
        setTxStatus(`Step 1/3: Approving ${manifest.demoPool.token0Symbol} for LeashHook…`);
        const hash = await writeContractAsync({
          chainId: manifest.chainId,
          address: manifest.demoPool.currency0,
          abi: demoErc20Abi,
          functionName: 'approve',
          args: [manifest.leashHook, maxUint256],
        });
        await publicClient.waitForTransactionReceipt({ hash });
      }

      if (amount1 > 0n && allow1 < amount1) {
        setTxStatus(`Step 2/3: Approving ${manifest.demoPool.token1Symbol} for LeashHook…`);
        const hash = await writeContractAsync({
          chainId: manifest.chainId,
          address: manifest.demoPool.currency1,
          abi: demoErc20Abi,
          functionName: 'approve',
          args: [manifest.leashHook, maxUint256],
        });
        await publicClient.waitForTransactionReceipt({ hash });
      }

      setTxStatus('Submitting LeashHook.deposit()…');
      const depositHash = await writeContractAsync({
        chainId: manifest.chainId,
        address: manifest.leashHook,
        abi: leashHookAbi,
        functionName: 'deposit',
        args: [
          poolKey,
          strategyAddress,
          {
            minWidth: rails.minWidth,
            maxWidth: rails.maxWidth,
            maxDrift: rails.maxDrift,
            maxMovesPerDay: rails.maxMovesPerDay,
            minDeployedBps: rails.minDeployedBps,
            maxTwapDeviation: rails.maxTwapDeviation,
          },
          tickLower,
          tickUpper,
          amount0,
          amount1,
          autoRebalance,
        ],
        value: isNative0 ? amount0 : 0n,
      });

      setTxStatus('Waiting for deposit confirmation…');
      await publicClient.waitForTransactionReceipt({ hash: depositHash });
      await balancesQuery.refetch();
      onDeposited();
      setTxStatus(
        `Position opened under ${STRATEGY_META[strategyKey].name}${autoRebalance ? ' with keeperless auto-rebalance enabled' : ''}.`,
      );
    } catch (err) {
      setTxError(decodeContractError(err));
      setTxStatus(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="rounded-xl border border-border-subtle bg-panel p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Droplets className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 id={headingId} className="text-sm font-semibold tracking-tight text-ink-primary">
              Open Delegated LP Position
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Lease range placement to a strategy inside strict LP-enforced guardrails — zero swaps, zero custody loss.
          </p>
        </div>

        <button
          type="button"
          disabled={!isReady || !isConnected || wrongNetwork || isMinting}
          onClick={handleMintFaucet}
          className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20 disabled:opacity-40"
        >
          {isMinting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Coins className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{isMinting ? 'Minting…' : 'Mint 1,000 Demo Tokens'}</span>
        </button>
      </div>

      {!isReady ? (
        <div className="mt-4 rounded-lg border border-dashed border-amber-500/35 bg-amber-500/[0.06] px-3.5 py-2.5 text-xs text-amber-200">
          {manifest.network} (Chain {manifest.chainId}) is not deployed yet. You can preview guardrail parameters below; switch to a deployed network or configure overrides in <strong>RPC / Addresses</strong> to deposit.
        </div>
      ) : null}

      <form
        ref={formRef}
        aria-labelledby={headingId}
        onSubmit={handleSubmit}
        noValidate
        className="mt-4 space-y-4"
      >
        {/* Strategy Radio Group (3 options -> visible radio cards per forms guide) */}
        <fieldset>
          <legend className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
            1. Select Strategy Contract
          </legend>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {STRATEGY_ORDER.map((key) => {
              const meta = STRATEGY_META[key];
              const radioId = `${idPrefix}-strat-${key}`;
              const selected = strategyKey === key;
              return (
                <label
                  key={key}
                  htmlFor={radioId}
                  className={`flex cursor-pointer flex-col gap-1 rounded-lg border p-3 transition ${
                    selected
                      ? 'border-emerald-400/60 bg-emerald-500/10'
                      : 'border-border-subtle bg-canvas/70 hover:border-border-strong'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      id={radioId}
                      type="radio"
                      name="depositStrategy"
                      value={key}
                      checked={selected}
                      onChange={() => setStrategyKey(key)}
                      className="h-4 w-4 shrink-0"
                    />
                    <span className="text-xs font-semibold text-ink-primary">
                      {meta.shortName}
                    </span>
                  </span>
                  <span className="pl-6 text-[11px] leading-snug text-ink-secondary">
                    {meta.tagline}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Keeperless Auto-Rebalance Highlight Toggle */}
        <div
          className={`rounded-lg border p-3.5 transition ${
            autoRebalance
              ? 'border-emerald-500/45 bg-emerald-500/[0.07]'
              : 'border-border-subtle bg-canvas/70'
          }`}
        >
          <div className="flex items-start gap-3">
            <input
              id={`${idPrefix}-auto`}
              name="autoRebalance"
              type="checkbox"
              checked={autoRebalance}
              onChange={(e) => setAutoRebalance(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer"
            />
            <div className="flex-1">
              <label
                htmlFor={`${idPrefix}-auto`}
                className="flex flex-wrap items-center gap-2 text-xs font-semibold text-ink-primary cursor-pointer"
              >
                <Cpu className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span>Keeperless Auto-Rebalance inside afterSwap</span>
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-numeric text-[10px] text-emerald-300">
                  {autoRebalance ? 'ENABLED' : 'MANUAL POKE ONLY'}
                </span>
              </label>
              <p className="mt-1 text-[11px] text-ink-secondary">
                Enrolls this position in <code className="font-numeric text-ink-primary">LeashHook</code>&apos;s bounded round-robin <code className="font-numeric text-ink-primary">_afterSwap</code> queue (max 2 moves / swap, try/catch isolated so swaps never revert).
              </p>
            </div>
          </div>
        </div>

        {/* Starting Range + Token Amounts */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <fieldset className="min-w-0 rounded-lg border border-border-subtle bg-canvas/70 p-3">
            <legend className="px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
              2. Starting Range (×{spacing})
            </legend>
            <div className="mt-1 grid grid-cols-2 gap-2.5">
              <div className="flex min-w-0 flex-col gap-1">
                <label htmlFor={`${idPrefix}-tl`} className="text-[11px] text-ink-secondary">
                  tickLower
                </label>
                <input
                  id={`${idPrefix}-tl`}
                  name="tickLower"
                  type="number"
                  min={minUsable}
                  max={maxUsable}
                  step={spacing}
                  value={tickLower}
                  aria-invalid={touched && Boolean(validation.range)}
                  aria-describedby={
                    touched && validation.range ? `${idPrefix}-range-err` : undefined
                  }
                  onBlur={() => setTouched(true)}
                  onChange={(e) => setTickLower(Number(e.target.value))}
                  className="w-full min-w-0 rounded-md border border-border-subtle bg-panel px-2.5 py-1.5 font-numeric text-xs text-ink-primary"
                />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <label htmlFor={`${idPrefix}-tu`} className="text-[11px] text-ink-secondary">
                  tickUpper
                </label>
                <input
                  id={`${idPrefix}-tu`}
                  name="tickUpper"
                  type="number"
                  min={minUsable}
                  max={maxUsable}
                  step={spacing}
                  value={tickUpper}
                  aria-invalid={touched && Boolean(validation.range)}
                  aria-describedby={
                    touched && validation.range ? `${idPrefix}-range-err` : undefined
                  }
                  onBlur={() => setTouched(true)}
                  onChange={(e) => setTickUpper(Number(e.target.value))}
                  className="w-full min-w-0 rounded-md border border-border-subtle bg-panel px-2.5 py-1.5 font-numeric text-xs text-ink-primary"
                />
              </div>
            </div>
            {touched && validation.range ? (
              <p id={`${idPrefix}-range-err`} className="mt-2 text-[11px] text-rose-300">
                {validation.range}
              </p>
            ) : (
              <p className="mt-2 font-numeric text-[11px] text-ink-muted">
                Width: {tickUpper - tickLower} ticks · Sentinel benchmark opens here
              </p>
            )}
          </fieldset>

          <fieldset className="min-w-0 rounded-lg border border-border-subtle bg-canvas/70 p-3">
            <legend className="px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
              3. Deposit Amounts (max)
            </legend>
            <div className="mt-1 grid grid-cols-2 gap-2.5">
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-1.5 gap-y-0.5 text-[11px]">
                  <label htmlFor={`${idPrefix}-amt0`} className="whitespace-nowrap text-ink-secondary">
                    {manifest.demoPool.token0Symbol}
                  </label>
                  <span className="whitespace-nowrap font-numeric text-[10px] text-ink-muted">
                    Bal:{' '}
                    {balancesQuery.data
                      ? formatTokenAmount(balancesQuery.data.bal0, 18, 2)
                      : '—'}
                  </span>
                </div>
                <input
                  id={`${idPrefix}-amt0`}
                  name="amount0Max"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={amount0Input}
                  aria-invalid={touched && Boolean(parsedAmounts.error)}
                  aria-describedby={
                    touched && parsedAmounts.error ? `${idPrefix}-amt-err` : undefined
                  }
                  onBlur={() => setTouched(true)}
                  onChange={(e) => {
                    setAmount0Input(e.target.value);
                    setTxError(null);
                  }}
                  className="w-full min-w-0 rounded-md border border-border-subtle bg-panel px-2.5 py-1.5 font-numeric text-xs text-ink-primary"
                />
              </div>

              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-1.5 gap-y-0.5 text-[11px]">
                  <label htmlFor={`${idPrefix}-amt1`} className="whitespace-nowrap text-ink-secondary">
                    {manifest.demoPool.token1Symbol}
                  </label>
                  <span className="whitespace-nowrap font-numeric text-[10px] text-ink-muted">
                    Bal:{' '}
                    {balancesQuery.data
                      ? formatTokenAmount(balancesQuery.data.bal1, 18, 2)
                      : '—'}
                  </span>
                </div>
                <input
                  id={`${idPrefix}-amt1`}
                  name="amount1Max"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={amount1Input}
                  aria-invalid={touched && Boolean(parsedAmounts.error)}
                  aria-describedby={
                    touched && parsedAmounts.error ? `${idPrefix}-amt-err` : undefined
                  }
                  onBlur={() => setTouched(true)}
                  onChange={(e) => {
                    setAmount1Input(e.target.value);
                    setTxError(null);
                  }}
                  className="w-full min-w-0 rounded-md border border-border-subtle bg-panel px-2.5 py-1.5 font-numeric text-xs text-ink-primary"
                />
              </div>
            </div>
            {touched && parsedAmounts.error ? (
              <p id={`${idPrefix}-amt-err`} className="mt-2 text-[11px] text-rose-300">
                {parsedAmounts.error}
              </p>
            ) : (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-ink-muted">
                <span>Unused remainder stays idle</span>
                <div className="flex items-center gap-1">
                  {['10', '50', '100'].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => {
                        setAmount0Input(amt);
                        setAmount1Input(amt);
                      }}
                      className="rounded border border-border-subtle bg-panel px-1.5 py-0.5 font-numeric text-[10px] text-ink-secondary hover:text-ink-primary"
                    >
                      {amt}
                      <span className="visually-hidden">
                        {' '}
                        {manifest.demoPool.token0Symbol} and {manifest.demoPool.token1Symbol}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </fieldset>
        </div>

        {/* Guardrails Grid */}
        <fieldset className="rounded-lg border border-border-subtle bg-canvas/70 p-3">
          <legend className="px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
            4. LP Guardrails (On-Chain Enforced)
          </legend>
          <div className="mt-1 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {(
              [
                ['minWidth', 'minWidth', spacing, spacing, MAX_INT24],
                ['maxWidth', 'maxWidth', spacing, spacing, MAX_INT24],
                ['maxDrift', 'maxDrift', spacing, 0, MAX_INT24],
                ['maxMovesPerDay', 'maxMoves/day', 1, 0, MAX_UINT16],
                [
                  'minDeployedBps',
                  `minDeployed (${formatBpsPercent(rails.minDeployedBps)})`,
                  100,
                  0,
                  10_000,
                ],
                ['maxTwapDeviation', 'maxTwapDev (0=off)', 20, 0, MAX_INT24],
              ] as const
            ).map(([field, label, step, min, max]) => {
              const inputId = `${idPrefix}-g-${field}`;
              const errId = `${inputId}-err`;
              const errMsg = touched ? validation[field] : undefined;
              return (
                <div key={field} className="flex min-w-0 flex-col gap-1">
                  <label htmlFor={inputId} className="text-[11px] leading-tight text-ink-secondary">
                    {label}
                  </label>
                  <input
                    id={inputId}
                    name={field}
                    type="number"
                    min={min}
                    max={max}
                    step={step}
                    value={rails[field]}
                    aria-invalid={Boolean(errMsg)}
                    aria-describedby={errMsg ? errId : undefined}
                    onBlur={() => setTouched(true)}
                    onChange={(e) =>
                      setRails((prev) => ({
                        ...prev,
                        [field]: Number(e.target.value),
                      }))
                    }
                    className="w-full min-w-0 rounded-md border border-border-subtle bg-panel px-2.5 py-1.5 font-numeric text-xs text-ink-primary"
                  />
                  {errMsg ? (
                    <span id={errId} className="text-[10px] text-rose-300">
                      {errMsg}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </fieldset>

        {/* Approval Hint + Submit */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-[11px] text-ink-secondary">
            {!isReady ? (
              <span className="text-amber-300">
                Awaiting deployment on {manifest.network} ({manifest.chainId}).
              </span>
            ) : !isConnected ? (
              <span>Connect wallet to approve tokens &amp; deposit.</span>
            ) : wrongNetwork ? (
              <span className="text-amber-300">
                Switch wallet to {manifest.network} ({manifest.chainId}) in the header to deposit.
              </span>
            ) : balancesQuery.isLoading ? (
              <span>Checking token balances &amp; allowances…</span>
            ) : needsApprove0 || needsApprove1 ? (
              <span className="text-amber-300">
                Will request ERC-20 approval for{' '}
                {[
                  needsApprove0 ? manifest.demoPool.token0Symbol : null,
                  needsApprove1 ? manifest.demoPool.token1Symbol : null,
                ]
                  .filter(Boolean)
                  .join(' & ')}{' '}
                before depositing.
              </span>
            ) : balancesQuery.data ? (
              <span className="text-emerald-300">
                Allowances ready for LeashHook.
              </span>
            ) : (
              <span>Unable to read allowances yet; approvals will run automatically if needed.</span>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !isReady}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50"
          >
            {isSubmitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {isSubmitting
                ? 'Processing…'
                : `Deposit to ${STRATEGY_META[strategyKey].shortName}`}
            </span>
          </button>
        </div>

        {/* Status / Error Live Regions (always mounted for reliable screen reader announcements) */}
        <div role="status" aria-live="polite" aria-atomic="true">
          {txStatus ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>{txStatus}</span>
            </div>
          ) : null}
        </div>

        <div role="alert" aria-atomic="true">
          {txError ? (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{txError}</span>
            </div>
          ) : null}
        </div>
      </form>
    </section>
  );
}
