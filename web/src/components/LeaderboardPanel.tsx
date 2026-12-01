import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  CopyCheck,
  ExternalLink,
  Minus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { Address, PublicClient } from 'viem';
import { backtesterAbi } from '../generated/abis';
import type { DeploymentManifest } from '../generated/deployments';
import {
  clampCenteredRange,
  DEFAULT_GUARDRAILS,
  GUARDRAIL_PRESETS,
  hasValidationErrors,
  maxUsableTick,
  minUsableTick,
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
import { getStrategyMetaByAddress, type StrategyMeta } from '../lib/strategies';

export interface SandboxState {
  rails: GuardrailsConfig;
  tickLower: number;
  tickUpper: number;
  window: number;
}

interface LeaderboardPanelProps {
  publicClient: PublicClient;
  manifest: DeploymentManifest;
  isReady: boolean;
  strategyLookup: Map<string, StrategyMeta>;
  latestTick: number | null;
  observationCount: number;
  sandbox: SandboxState;
  onChangeSandbox: (next: SandboxState) => void;
  onApplyToDeposit: (rails: GuardrailsConfig, tickLower: number, tickUpper: number) => void;
}

interface ScorecardRow {
  strategy: Address;
  author: Address;
  perfFeeBps: number;
  liveWins: number;
  liveTies: number;
  liveLosses: number;
  replay: {
    strategyValue: bigint;
    benchmarkValue: bigint;
    steps: number;
    moves: number;
    rejected: number;
    finalLower: number;
    finalUpper: number;
  };
}

export function LeaderboardPanel({
  publicClient,
  manifest,
  isReady,
  strategyLookup,
  latestTick,
  observationCount,
  sandbox,
  onChangeSandbox,
  onApplyToDeposit,
}: LeaderboardPanelProps) {
  const idPrefix = useId();
  const tableCaptionId = useId();
  const [copiedNotice, setCopiedNotice] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const spacing = manifest.demoPool.tickSpacing || 60;
  const minUsable = minUsableTick(spacing);
  const maxUsable = maxUsableTick(spacing);

  const candidateAddresses = useMemo(
    () =>
      [
        manifest.strategies.hold,
        manifest.strategies.trailing,
        manifest.strategies.volatility,
      ].filter((a) => isNonZeroAddress(a)),
    [manifest.strategies],
  );

  // Backtester.MAX_COMPARISON_STEPS = 512: candidates * (window - 1) <= 512
  const maxSafeWindow = Math.min(
    512,
    Math.floor(512 / Math.max(1, candidateAddresses.length)) + 1,
  );
  const effectiveWindow = Math.max(2, Math.min(sandbox.window, maxSafeWindow));

  const validation = useMemo(
    () =>
      validateGuardrailsAndRange(
        sandbox.rails,
        spacing,
        sandbox.tickLower,
        sandbox.tickUpper,
      ),
    [sandbox.rails, spacing, sandbox.tickLower, sandbox.tickUpper],
  );
  const isValid = !hasValidationErrors(validation);

  const deferredSandbox = useDeferredValue(sandbox);
  const deferredWindow = Math.max(2, Math.min(deferredSandbox.window, maxSafeWindow));
  const deferredValid = useMemo(
    () =>
      !hasValidationErrors(
        validateGuardrailsAndRange(
          deferredSandbox.rails,
          spacing,
          deferredSandbox.tickLower,
          deferredSandbox.tickUpper,
        ),
      ),
    [deferredSandbox, spacing],
  );

  const canQuery =
    isReady &&
    isNonZeroAddress(manifest.backtester) &&
    candidateAddresses.length > 0 &&
    deferredValid;

  const compareQuery = useQuery<ScorecardRow[]>({
    queryKey: [
      'backtester-compare',
      manifest.chainId,
      manifest.rpcUrl,
      manifest.backtester,
      manifest.demoPool.poolId,
      candidateAddresses,
      deferredSandbox.rails,
      deferredSandbox.tickLower,
      deferredSandbox.tickUpper,
      deferredWindow,
      observationCount,
    ],
    enabled: canQuery,
    staleTime: 6_000,
    retry: 1,
    retryDelay: 500,
    queryFn: async () => {
      const result = await publicClient.readContract({
        address: manifest.backtester,
        abi: backtesterAbi,
        functionName: 'compare',
        args: [
          manifest.demoPool.poolId,
          candidateAddresses,
          {
            minWidth: deferredSandbox.rails.minWidth,
            maxWidth: deferredSandbox.rails.maxWidth,
            maxDrift: deferredSandbox.rails.maxDrift,
            maxMovesPerDay: deferredSandbox.rails.maxMovesPerDay,
            minDeployedBps: deferredSandbox.rails.minDeployedBps,
            maxTwapDeviation: deferredSandbox.rails.maxTwapDeviation,
          },
          deferredSandbox.tickLower,
          deferredSandbox.tickUpper,
          deferredWindow,
        ],
      });

      return result.map((card) => ({
        strategy: card.strategy,
        author: card.author,
        perfFeeBps: Number(card.perfFeeBps),
        liveWins: Number(card.liveWins),
        liveTies: Number(card.liveTies),
        liveLosses: Number(card.liveLosses),
        replay: {
          strategyValue: BigInt(card.replay.strategyValue),
          benchmarkValue: BigInt(card.replay.benchmarkValue),
          steps: Number(card.replay.steps),
          moves: Number(card.replay.moves),
          rejected: Number(card.replay.rejected),
          finalLower: Number(card.replay.finalLower),
          finalUpper: Number(card.replay.finalUpper),
        },
      }));
    },
  });

  const bestStrategyAddress = useMemo(() => {
    const rows = compareQuery.data;
    if (!rows || rows.length === 0) return null;
    let best = rows[0]!;
    for (let i = 1; i < rows.length; i++) {
      const candidate = rows[i]!;
      if (candidate.replay.strategyValue > best.replay.strategyValue) {
        best = candidate;
      }
    }
    return best.strategy.toLowerCase();
  }, [compareQuery.data]);

  const updateRail = <K extends keyof GuardrailsConfig>(
    key: K,
    value: number,
  ) => {
    onChangeSandbox({
      ...sandbox,
      rails: { ...sandbox.rails, [key]: value },
    });
  };

  const handleCenterOnPool = () => {
    if (latestTick === null) return;
    const { tickLower: nextLower, tickUpper: nextUpper } = clampCenteredRange(
      latestTick,
      sandbox.tickUpper - sandbox.tickLower,
      spacing,
      sandbox.rails.minWidth,
      sandbox.rails.maxWidth,
    );
    onChangeSandbox({
      ...sandbox,
      tickLower: nextLower,
      tickUpper: nextUpper,
    });
  };

  const handleCopyToDeposit = () => {
    onApplyToDeposit(sandbox.rails, sandbox.tickLower, sandbox.tickUpper);
    setCopiedNotice(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedNotice(false);
      copyTimerRef.current = null;
    }, 2200);
  };

  const token1Symbol = manifest.demoPool.token1Symbol;

  return (
    <section className="rounded-xl border border-border-subtle bg-panel p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Trophy className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold tracking-tight text-ink-primary">
              On-Chain Strategy Leaderboard &amp; Guardrail Sandbox
            </h2>
            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-numeric text-[10px] font-medium text-emerald-300">
              READ-ONLY · NO WALLET NEEDED
            </span>
          </div>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Live <code className="font-numeric text-[11px] text-ink-primary">Backtester.compare()</code> replay over on-chain pool history using identical zero-swap, TWAP, and rate-limit rules as <code className="font-numeric text-[11px] text-ink-primary">LeashHook</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyToDeposit}
            disabled={!isValid}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-40"
          >
            <CopyCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copiedNotice ? 'Copied to Deposit' : 'Use in Deposit Form'}</span>
          </button>
          <span role="status" aria-live="polite" className="visually-hidden">
            {copiedNotice ? 'Sandbox guardrails and starting range copied to Deposit Form.' : ''}
          </span>
          <button
            type="button"
            onClick={() =>
              onChangeSandbox({
                rails: DEFAULT_GUARDRAILS,
                tickLower: -120,
                tickUpper: 120,
                window: 64,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-panel-elevated px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-border-strong hover:text-ink-primary"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Presets Strip */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          Presets
        </span>
        {GUARDRAIL_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() =>
              onChangeSandbox({
                ...sandbox,
                rails: preset.rails,
                tickLower: preset.tickLower,
                tickUpper: preset.tickUpper,
              })
            }
            className="rounded-md border border-border-subtle bg-canvas px-2.5 py-1 text-xs font-medium text-ink-secondary transition hover:border-cyan-500/50 hover:text-ink-primary"
          >
            {preset.label}
          </button>
        ))}
        {latestTick !== null ? (
          <button
            type="button"
            onClick={handleCenterOnPool}
            className="rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-300 transition hover:bg-cyan-500/20"
          >
            Center on Tick ({formatTick(latestTick)})
          </button>
        ) : null}
      </div>

      {/* Guardrails & Starting Range Controls */}
      <fieldset className="mt-4 rounded-lg border border-border-subtle bg-canvas/70 p-3.5">
        <legend className="px-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
          Simulation Guardrails &amp; Starting Band
        </legend>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {/* minWidth */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={`${idPrefix}-minWidth`} className="text-ink-secondary">
                minWidth (ticks)
              </label>
              <span className="font-numeric font-semibold text-ink-primary">
                {sandbox.rails.minWidth}
              </span>
            </div>
            <input
              id={`${idPrefix}-minWidth`}
              type="range"
              min={spacing}
              max={1200}
              step={spacing}
              value={sandbox.rails.minWidth}
              aria-invalid={Boolean(validation.minWidth)}
              aria-describedby={validation.minWidth ? `${idPrefix}-minWidth-err` : undefined}
              onChange={(e) => {
                const nextMin = Number(e.target.value);
                onChangeSandbox({
                  ...sandbox,
                  rails: {
                    ...sandbox.rails,
                    minWidth: nextMin,
                    maxWidth: Math.max(sandbox.rails.maxWidth, nextMin),
                  },
                });
              }}
              className="w-full cursor-pointer"
            />
            {validation.minWidth ? (
              <p id={`${idPrefix}-minWidth-err`} className="text-[11px] text-rose-300">
                {validation.minWidth}
              </p>
            ) : null}
          </div>

          {/* maxWidth */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={`${idPrefix}-maxWidth`} className="text-ink-secondary">
                maxWidth (ticks)
              </label>
              <span className="font-numeric font-semibold text-ink-primary">
                {sandbox.rails.maxWidth}
              </span>
            </div>
            <input
              id={`${idPrefix}-maxWidth`}
              type="range"
              min={spacing}
              max={2400}
              step={spacing}
              value={sandbox.rails.maxWidth}
              aria-invalid={Boolean(validation.maxWidth)}
              aria-describedby={validation.maxWidth ? `${idPrefix}-maxWidth-err` : undefined}
              onChange={(e) => {
                const nextMax = Number(e.target.value);
                onChangeSandbox({
                  ...sandbox,
                  rails: {
                    ...sandbox.rails,
                    maxWidth: nextMax,
                    minWidth: Math.min(sandbox.rails.minWidth, nextMax),
                  },
                });
              }}
              className="w-full cursor-pointer"
            />
            {validation.maxWidth ? (
              <p id={`${idPrefix}-maxWidth-err`} className="text-[11px] text-rose-300">
                {validation.maxWidth}
              </p>
            ) : null}
          </div>

          {/* maxDrift */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={`${idPrefix}-maxDrift`} className="text-ink-secondary">
                maxDrift (ticks / move)
              </label>
              <span className="font-numeric font-semibold text-ink-primary">
                {sandbox.rails.maxDrift}
              </span>
            </div>
            <input
              id={`${idPrefix}-maxDrift`}
              type="range"
              min={0}
              max={1800}
              step={spacing}
              value={sandbox.rails.maxDrift}
              onChange={(e) => updateRail('maxDrift', Number(e.target.value))}
              className="w-full cursor-pointer"
            />
          </div>

          {/* maxMovesPerDay */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={`${idPrefix}-maxMoves`} className="text-ink-secondary">
                maxMovesPerDay
              </label>
              <span className="font-numeric font-semibold text-ink-primary">
                {sandbox.rails.maxMovesPerDay} / UTC day
              </span>
            </div>
            <input
              id={`${idPrefix}-maxMoves`}
              type="range"
              min={0}
              max={24}
              step={1}
              value={sandbox.rails.maxMovesPerDay}
              onChange={(e) => updateRail('maxMovesPerDay', Number(e.target.value))}
              className="w-full cursor-pointer"
            />
          </div>

          {/* minDeployedBps */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={`${idPrefix}-minDep`} className="text-ink-secondary">
                minDeployedBps
              </label>
              <span className="font-numeric font-semibold text-ink-primary">
                {sandbox.rails.minDeployedBps} ({formatBpsPercent(sandbox.rails.minDeployedBps)})
              </span>
            </div>
            <input
              id={`${idPrefix}-minDep`}
              type="range"
              min={0}
              max={9500}
              step={250}
              value={sandbox.rails.minDeployedBps}
              onChange={(e) => updateRail('minDeployedBps', Number(e.target.value))}
              className="w-full cursor-pointer"
            />
          </div>

          {/* maxTwapDeviation */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={`${idPrefix}-maxTwap`} className="text-ink-secondary">
                maxTwapDeviation
              </label>
              <span className="font-numeric font-semibold text-cyan-300">
                {sandbox.rails.maxTwapDeviation === 0
                  ? '0 (OFF)'
                  : `±${sandbox.rails.maxTwapDeviation} ticks`}
              </span>
            </div>
            <input
              id={`${idPrefix}-maxTwap`}
              type="range"
              min={0}
              max={1200}
              step={20}
              value={sandbox.rails.maxTwapDeviation}
              onChange={(e) => updateRail('maxTwapDeviation', Number(e.target.value))}
              className="w-full cursor-pointer"
            />
          </div>
        </div>

        {/* Starting Range + Window Row */}
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-border-subtle pt-3.5 sm:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor={`${idPrefix}-lower`} className="text-xs text-ink-secondary">
              Starting tickLower (×{spacing})
            </label>
            <input
              id={`${idPrefix}-lower`}
              type="number"
              min={minUsable}
              max={maxUsable}
              step={spacing}
              value={sandbox.tickLower}
              aria-invalid={Boolean(validation.range)}
              aria-describedby={validation.range ? `${idPrefix}-range-err` : undefined}
              onChange={(e) =>
                onChangeSandbox({
                  ...sandbox,
                  tickLower: Number(e.target.value),
                })
              }
              className="w-full min-w-0 rounded-md border border-border-subtle bg-panel px-3 py-1.5 font-numeric text-xs text-ink-primary focus:border-cyan-400"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor={`${idPrefix}-upper`} className="text-xs text-ink-secondary">
              Starting tickUpper (×{spacing})
            </label>
            <input
              id={`${idPrefix}-upper`}
              type="number"
              min={minUsable}
              max={maxUsable}
              step={spacing}
              value={sandbox.tickUpper}
              aria-invalid={Boolean(validation.range)}
              aria-describedby={validation.range ? `${idPrefix}-range-err` : undefined}
              onChange={(e) =>
                onChangeSandbox({
                  ...sandbox,
                  tickUpper: Number(e.target.value),
                })
              }
              className="w-full min-w-0 rounded-md border border-border-subtle bg-panel px-3 py-1.5 font-numeric text-xs text-ink-primary focus:border-cyan-400"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={`${idPrefix}-window`} className="text-ink-secondary">
                Replay Window
              </label>
              <span className="font-numeric font-semibold text-ink-primary">
                {effectiveWindow} obs
              </span>
            </div>
            <input
              id={`${idPrefix}-window`}
              type="range"
              min={2}
              max={maxSafeWindow}
              step={1}
              value={effectiveWindow}
              onChange={(e) =>
                onChangeSandbox({
                  ...sandbox,
                  window: Number(e.target.value),
                })
              }
              className="mt-1.5 w-full cursor-pointer"
            />
          </div>
        </div>

        {validation.range ? (
          <p
            id={`${idPrefix}-range-err`}
            role="alert"
            className="mt-2.5 flex items-center gap-1.5 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200"
          >
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{validation.range}</span>
          </p>
        ) : null}
      </fieldset>

      {/* Results Area */}
      <div className="mt-4">
        {!isReady ? (
          <div className="rounded-lg border border-dashed border-border-subtle bg-canvas/60 px-4 py-8 text-center">
            <p className="text-sm font-medium text-ink-primary">
              {manifest.network} is not deployed yet
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              Run <code className="font-numeric text-ink-primary">Deploy.s.sol</code> +{' '}
              <code className="font-numeric text-ink-primary">SeedDemoPool.s.sol</code>, re-run{' '}
              <code className="font-numeric text-ink-primary">node scripts/sync-artifacts.mjs</code>, or enter live addresses under <strong>RPC / Addresses</strong>.
            </p>
          </div>
        ) : !isValid ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-5 text-center text-xs text-amber-200">
            Adjust the starting range or guardrails above to satisfy <code className="font-numeric">GuardrailsLib</code> constraints.
          </div>
        ) : compareQuery.isError ? (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-4 py-4 text-xs text-rose-200"
          >
            <p className="font-semibold">Backtester.compare() reverted or failed</p>
            <p className="mt-1 font-numeric text-[11px] text-rose-300/90">
              {decodeContractError(compareQuery.error)}
            </p>
          </div>
        ) : compareQuery.isLoading && !compareQuery.data ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-44 animate-pulse rounded-lg border border-border-subtle bg-panel-elevated/60"
              />
            ))}
          </div>
        ) : compareQuery.data && compareQuery.data.length > 0 ? (
          <div className="space-y-4">
            {/* Comparison Cards */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {compareQuery.data.map((card) => {
                const meta = getStrategyMetaByAddress(card.strategy, strategyLookup);
                const delta = computeValueDelta(
                  card.replay.strategyValue,
                  card.replay.benchmarkValue,
                );
                const isWinner =
                  bestStrategyAddress === card.strategy.toLowerCase() &&
                  delta.sign === 'pos';

                return (
                  <article
                    key={card.strategy}
                    className={`strategy-card flex min-w-0 flex-col justify-between rounded-lg border p-4 transition ${
                      isWinner
                        ? 'border-emerald-500/50 bg-emerald-500/[0.04] shadow-[0_0_24px_rgba(52,211,153,0.08)]'
                        : 'border-border-subtle bg-panel-elevated/70'
                    }`}
                  >
                    <div>
                      <header className="strategy-card-header">
                        <div className="strategy-card-title">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: meta.dotColor }}
                              aria-hidden="true"
                            />
                            <h3 className="break-words text-sm font-semibold text-ink-primary">
                              {meta.name}
                            </h3>
                          </div>
                          <p className="mt-1 text-[11px] leading-snug text-ink-secondary">
                            {meta.tagline}
                          </p>
                        </div>
                        {isWinner ? (
                          <span className="strategy-card-badge inline-flex items-center gap-1 rounded border border-emerald-400/40 bg-emerald-400/15 px-1.5 py-0.5 font-numeric text-[10px] font-semibold text-emerald-300">
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            LEADER
                          </span>
                        ) : (
                          <span
                            className={`strategy-card-badge inline-flex items-center rounded border px-1.5 py-0.5 font-numeric text-[10px] font-medium ${meta.accentClass}`}
                          >
                            {meta.badge}
                          </span>
                        )}
                      </header>

                      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-2 border-y border-border-subtle/80 py-3">
                        <div className="min-w-0">
                          <div className="text-[11px] uppercase tracking-wider text-ink-muted">
                            Replay Value ({token1Symbol})
                          </div>
                          <div className="mt-0.5 font-numeric text-lg font-semibold text-ink-primary">
                            {formatTokenAmount(card.replay.strategyValue, 18, 4)}
                          </div>
                        </div>

                        <div className="min-w-0 text-right">
                          <div className="text-[11px] uppercase tracking-wider text-ink-muted">
                            vs Passive
                          </div>
                          <div
                            className={`mt-0.5 inline-flex items-center gap-0.5 font-numeric text-sm font-semibold ${
                              delta.sign === 'pos'
                                ? 'text-emerald-300'
                                : delta.sign === 'neg'
                                  ? 'text-rose-300'
                                  : 'text-ink-secondary'
                            }`}
                          >
                            {delta.sign === 'pos' ? (
                              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : delta.sign === 'neg' ? (
                              <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>{delta.pctText}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                      <div className="min-w-0">
                        <dt className="text-[11px] text-ink-muted">Moves / Rejected</dt>
                        <dd className="font-numeric font-medium text-ink-primary">
                          <span className="text-emerald-300">{card.replay.moves}</span>
                          <span className="text-ink-muted"> / </span>
                          <span
                            className={
                              card.replay.rejected > 0
                                ? 'text-amber-300'
                                : 'text-ink-secondary'
                            }
                          >
                            {card.replay.rejected}
                          </span>
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-[11px] text-ink-muted">Perf Fee</dt>
                        <dd className="font-numeric font-medium text-ink-primary">
                          {formatBpsPercent(card.perfFeeBps)}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-[11px] text-ink-muted">Final Range</dt>
                        <dd className="break-words font-numeric font-medium text-ink-primary">
                          [{formatTick(card.replay.finalLower)},{' '}
                          {formatTick(card.replay.finalUpper)}]
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-[11px] text-ink-muted">Settled W / T / L</dt>
                        <dd className="font-numeric font-medium">
                          <span className="text-emerald-300">{card.liveWins}</span>
                          <span className="text-ink-muted"> / </span>
                          <span className="text-ink-secondary">{card.liveTies}</span>
                          <span className="text-ink-muted"> / </span>
                          <span className="text-rose-300">{card.liveLosses}</span>
                        </dd>
                      </div>
                    </dl>

                    {(() => {
                      const strategyUrl = explorerAddressUrl(
                        manifest.explorerUrl,
                        card.strategy,
                      );
                      if (!strategyUrl) return null;
                      return (
                        <div className="mt-3 flex items-center justify-between border-t border-border-subtle/70 pt-2.5 text-[11px]">
                          <span className="text-ink-muted">Contract</span>
                          <a
                            href={strategyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-numeric text-cyan-300 transition hover:text-cyan-200"
                          >
                            <span>{shortAddress(card.strategy)}</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            <span className="visually-hidden">
                              {' '}
                              {meta.name} on explorer
                            </span>
                          </a>
                        </div>
                      );
                    })()}
                  </article>
                );
              })}
            </div>

            {/* Responsive Accessible Comparison Table */}
            <div
              tabIndex={0}
              role="region"
              aria-labelledby={tableCaptionId}
              className="table-wrapper"
            >
              <table className="leaderboard-table text-xs">
                <caption
                  id={tableCaptionId}
                  className="border-b border-border-subtle bg-panel-elevated/80 px-4 py-2 text-left text-[11px] font-medium text-ink-secondary"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Award className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                    Deterministic replay across {compareQuery.data[0]?.replay.steps ?? 0} observation intervals (gross of author performance fee; values in {token1Symbol})
                  </span>
                </caption>
                <thead>
                  <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-ink-secondary">
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Strategy
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                      Strategy ({token1Symbol})
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                      Benchmark ({token1Symbol})
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                      Δ vs Hold
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                      Moves / Rej
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                      Final Range
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                      Perf Fee
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                      Live W / T / L
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {compareQuery.data.map((card) => {
                    const meta = getStrategyMetaByAddress(card.strategy, strategyLookup);
                    const delta = computeValueDelta(
                      card.replay.strategyValue,
                      card.replay.benchmarkValue,
                    );
                    return (
                      <tr
                        key={card.strategy}
                        className="border-t border-border-subtle/70 text-ink-primary"
                      >
                        <th scope="row" className="px-4 py-3 font-medium">
                          <span className="inline-flex items-center gap-2">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: meta.dotColor }}
                              aria-hidden="true"
                            />
                            <span>{meta.name}</span>
                          </span>
                        </th>
                        <td className="px-4 py-3 text-right font-numeric">
                          {formatTokenAmount(card.replay.strategyValue, 18, 4)}
                        </td>
                        <td className="px-4 py-3 text-right font-numeric text-ink-secondary">
                          {formatTokenAmount(card.replay.benchmarkValue, 18, 4)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-numeric font-semibold ${
                            delta.sign === 'pos'
                              ? 'text-emerald-300'
                              : delta.sign === 'neg'
                                ? 'text-rose-300'
                                : 'text-ink-secondary'
                          }`}
                        >
                          {delta.pctText}{' '}
                          <span className="text-[10px] font-normal text-ink-muted">
                            ({delta.bpsText})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-numeric">
                          {card.replay.moves} / {card.replay.rejected}
                        </td>
                        <td className="px-4 py-3 text-right font-numeric">
                          [{formatTick(card.replay.finalLower)},{' '}
                          {formatTick(card.replay.finalUpper)}]
                        </td>
                        <td className="px-4 py-3 text-right font-numeric">
                          {formatBpsPercent(card.perfFeeBps)}
                        </td>
                        <td className="px-4 py-3 text-right font-numeric">
                          <span className="text-emerald-300">{card.liveWins}</span>/
                          <span className="text-ink-secondary">{card.liveTies}</span>/
                          <span className="text-rose-300">{card.liveLosses}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
