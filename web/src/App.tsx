import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Cpu,
  ExternalLink,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { useActiveNetwork } from './hooks/useActiveNetwork';
import { usePoolTelemetry } from './hooks/usePoolTelemetry';
import { HeaderBar } from './components/HeaderBar';
import { SettingsModal } from './components/SettingsModal';
import { TelemetryChart } from './components/TelemetryChart';
import { LeaderboardPanel, type SandboxState } from './components/LeaderboardPanel';
import { DepositForm } from './components/DepositForm';
import { PositionsManager } from './components/PositionsManager';
import { DemoSwapPanel } from './components/DemoSwapPanel';
import { DEPLOYMENTS, SUPPORTED_CHAIN_IDS } from './generated/deployments';
import { DEFAULT_GUARDRAILS, type GuardrailsConfig } from './lib/guardrails';
import {
  decodeContractError,
  explorerAddressUrl,
  isNonZeroAddress,
  shortAddress,
} from './lib/format';

export function App() {
  const queryClient = useQueryClient();
  const {
    chainId,
    setChainId,
    manifest,
    baseManifest,
    activeOverride,
    hasOverride,
    saveOverride,
    resetOverride,
    publicClient,
    poolKey,
    strategyLookup,
    isReady,
  } = useActiveNetwork();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const [sandbox, setSandbox] = useState<SandboxState>({
    rails: DEFAULT_GUARDRAILS,
    tickLower: -120,
    tickUpper: 120,
    window: 64,
  });

  const [depositPreset, setDepositPreset] = useState<{
    rails: GuardrailsConfig;
    tickLower: number;
    tickUpper: number;
    version: number;
  } | null>(null);

  const telemetryQuery = usePoolTelemetry(publicClient, manifest, isReady);

  const handleRefreshAll = useCallback(() => {
    setRefreshNonce((n) => n + 1);
    void queryClient.invalidateQueries();
  }, [queryClient]);

  const handleApplyToDeposit = useCallback(
    (rails: GuardrailsConfig, tickLower: number, tickUpper: number) => {
      setDepositPreset((prev) => ({
        rails: { ...rails },
        tickLower,
        tickUpper,
        version: (prev?.version ?? 0) + 1,
      }));
    },
    [],
  );

  const telemetry = telemetryQuery.data;
  const fallbackDeployedChain = SUPPORTED_CHAIN_IDS.find(
    (id) => id !== chainId && DEPLOYMENTS[id].deployed,
  );

  const explorerContracts: Array<{ label: string; addr: string }> = [
    { label: 'LeashHook', addr: manifest.leashHook },
    { label: 'Backtester', addr: manifest.backtester },
    { label: 'PoolManager', addr: manifest.poolManager },
    { label: 'HoldStrategy', addr: manifest.strategies.hold },
    { label: 'TrailingRange', addr: manifest.strategies.trailing },
    { label: 'VolatilityWidth', addr: manifest.strategies.volatility },
    { label: 'Router', addr: manifest.swapRouter },
  ];

  const liveExplorerLinks = explorerContracts
    .map((item) => ({
      ...item,
      href: explorerAddressUrl(manifest.explorerUrl, item.addr),
    }))
    .filter((item): item is { label: string; addr: string; href: string } =>
      Boolean(item.href),
    );

  const renderFooterAddress = (label: string, addr: string) => {
    if (!isNonZeroAddress(addr)) {
      return (
        <span key={label}>
          {label}: <span className="text-ink-secondary">Not deployed</span>
        </span>
      );
    }
    const href = explorerAddressUrl(manifest.explorerUrl, addr);
    if (href) {
      return (
        <a
          key={label}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-ink-secondary transition hover:text-cyan-300"
        >
          <span>
            {label}: {shortAddress(addr)}
          </span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      );
    }
    return (
      <span key={label}>
        {label}: {shortAddress(addr)}
      </span>
    );
  };

  return (
    <div className="min-h-dvh flex flex-col">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <HeaderBar
        chainId={chainId}
        onSelectChain={setChainId}
        manifest={manifest}
        isReady={isReady}
        hasOverride={hasOverride}
        onOpenSettings={() => setSettingsOpen(true)}
        telemetry={telemetry}
        telemetryLoading={telemetryQuery.isFetching}
        telemetryError={telemetryQuery.isError}
        onRefreshAll={handleRefreshAll}
      />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-5 focus:outline-none sm:px-6"
      >
        {!isReady ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-4 py-3 text-xs text-amber-100"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-amber-200">
                  {manifest.network} (Chain {manifest.chainId}) is awaiting contract deployment
                </p>
                <p className="mt-0.5 text-amber-100/80">
                  No live LeashHook manifest is published for this chain yet. Run{' '}
                  <code className="font-numeric text-amber-50">Deploy.s.sol</code> +{' '}
                  <code className="font-numeric text-amber-50">SeedDemoPool.s.sol</code> and{' '}
                  <code className="font-numeric text-amber-50">pnpm sync</code>, or enter custom contract addresses under{' '}
                  <strong>RPC / Addresses</strong>.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {fallbackDeployedChain !== undefined ? (
                <button
                  type="button"
                  onClick={() => setChainId(fallbackDeployedChain)}
                  className="rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-300"
                >
                  Switch to {DEPLOYMENTS[fallbackDeployedChain].network} ({fallbackDeployedChain})
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-panel/80 px-3 py-1.5 text-xs font-medium text-amber-100 transition hover:bg-panel-elevated"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Configure RPC / Addresses</span>
              </button>
            </div>
          </div>
        ) : (
          /* Mechanism Highlights & Live Unichain Quick-Verify Strip */
          <section className="rounded-xl border border-border-subtle bg-panel/85 p-3.5 sm:p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="flex items-start gap-2.5 rounded-lg border border-border-subtle/80 bg-canvas/70 px-3 py-2.5">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-ink-primary">
                    <span>Closed-Block Anti-Sandwich</span>
                    {chainId === 1301 ? (
                      <span className="rounded border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-px font-numeric text-[10px] font-medium text-cyan-300">
                        UNICHAIN 1s BLOCKS
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-ink-secondary">
                    Same-block swaps are skipped (<code className="font-numeric text-ink-primary">obs.ts == block.ts</code>); Unichain&apos;s 1-second blocks make this 1-block defense near-real-time.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-lg border border-border-subtle/80 bg-canvas/70 px-3 py-2.5">
                <Cpu
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink-primary">
                    Zero-Swap Keeperless <code className="font-numeric text-[11px]">_afterSwap</code>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-ink-secondary">
                    Strategies redeploy single-sided inventory inside <code className="font-numeric text-ink-primary">afterSwap</code> (max 2 moves/swap, gas-capped &amp; try/catch isolated) — zero swaps, zero custody loss.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-lg border border-border-subtle/80 bg-canvas/70 px-3 py-2.5">
                <Scale
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink-primary">
                    1-Unit Sentinel Performance Fees
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-ink-secondary">
                    Every LP leaves a 1-unit passive sentinel at the starting range; author fees accrue strictly on TWAP-valued excess above that exact benchmark.
                  </p>
                </div>
              </div>
            </div>

            {liveExplorerLinks.length > 0 ? (
              <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-border-subtle/70 pt-2.5 text-[11px]">
                <span className="font-medium uppercase tracking-wider text-ink-muted">
                  Verify on Uniscan:
                </span>
                {liveExplorerLinks.map((item) => (
                  <a
                    key={item.label}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-border-subtle bg-canvas px-2 py-0.5 font-numeric text-[11px] text-ink-secondary transition hover:border-cyan-500/50 hover:text-cyan-200"
                  >
                    <span className="text-ink-primary">{item.label}</span>
                    <span className="text-ink-muted">{shortAddress(item.addr)}</span>
                    <ExternalLink className="h-2.5 w-2.5 text-cyan-400" aria-hidden="true" />
                  </a>
                ))}
              </div>
            ) : null}
          </section>
        )}

        {/* Top Row: Telemetry Chart + Demo Swap Simulator */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <TelemetryChart
              observations={telemetry?.observations ?? []}
              twapTick={telemetry?.twapTick ?? null}
              hasTwap={telemetry?.hasTwap ?? false}
              rangeLower={sandbox.tickLower}
              rangeUpper={sandbox.tickUpper}
              chainId={chainId}
              isReady={isReady}
              isLoading={telemetryQuery.isLoading}
              errorMessage={
                telemetryQuery.isError
                  ? decodeContractError(telemetryQuery.error)
                  : undefined
              }
            />
          </div>
          <div className="min-w-0 lg:col-span-5">
            <DemoSwapPanel
              publicClient={publicClient}
              manifest={manifest}
              poolKey={poolKey}
              isReady={isReady}
              latestTick={telemetry?.latestTick ?? null}
              onSwapComplete={handleRefreshAll}
            />
          </div>
        </div>

        {/* Full-Width Strategy Leaderboard & Guardrail Sandbox */}
        <LeaderboardPanel
          publicClient={publicClient}
          manifest={manifest}
          isReady={isReady}
          strategyLookup={strategyLookup}
          latestTick={telemetry?.latestTick ?? null}
          observationCount={telemetry?.observationCount ?? 0}
          sandbox={sandbox}
          onChangeSandbox={setSandbox}
          onApplyToDeposit={handleApplyToDeposit}
        />

        {/* Bottom Row: Deposit Form + Positions & Author Fees */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="min-w-0 xl:col-span-5">
            <DepositForm
              publicClient={publicClient}
              manifest={manifest}
              poolKey={poolKey}
              isReady={isReady}
              externalPreset={depositPreset}
              onDeposited={handleRefreshAll}
            />
          </div>
          <div className="min-w-0 xl:col-span-7">
            <PositionsManager
              publicClient={publicClient}
              manifest={manifest}
              isReady={isReady}
              strategyLookup={strategyLookup}
              nextId={telemetry ? telemetry.nextId : null}
              refreshNonce={refreshNonce}
              onMutated={handleRefreshAll}
            />
          </div>
        </div>
      </main>

      <footer className="mt-8 border-t border-border-subtle bg-panel/70 py-4 text-xs text-ink-muted">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-numeric text-[11px]">
            {explorerContracts.map((item) =>
              renderFooterAddress(item.label, item.addr),
            )}
          </div>
          <div>
            Leash Protocol · Zero-Swap LP Guardrails &amp; Sentinel Performance Fees on Uniswap v4
          </div>
        </div>
      </footer>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        manifest={manifest}
        baseManifest={baseManifest}
        activeOverride={activeOverride}
        onSave={saveOverride}
        onReset={resetOverride}
      />
    </div>
  );
}
export default App;
