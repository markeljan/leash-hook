import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ExternalLink, SlidersHorizontal } from 'lucide-react';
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
import { decodeContractError, isNonZeroAddress, shortAddress } from './lib/format';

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
  const explorerBase = manifest.explorerUrl.replace(/\/$/, '');

  const renderFooterAddress = (label: string, addr: string) => {
    if (!isNonZeroAddress(addr)) {
      return (
        <span>
          {label}: <span className="text-ink-secondary">Not deployed</span>
        </span>
      );
    }
    if (explorerBase) {
      return (
        <a
          href={`${explorerBase}/address/${addr}`}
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
      <span>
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
        ) : null}

        {/* Top Row: Telemetry Chart + Demo Swap Simulator */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <TelemetryChart
              observations={telemetry?.observations ?? []}
              twapTick={telemetry?.twapTick ?? null}
              hasTwap={telemetry?.hasTwap ?? false}
              rangeLower={sandbox.tickLower}
              rangeUpper={sandbox.tickUpper}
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
              nextId={telemetry?.nextId ?? 1n}
              refreshNonce={refreshNonce}
              onMutated={handleRefreshAll}
            />
          </div>
        </div>
      </main>

      <footer className="mt-8 border-t border-border-subtle bg-panel/70 py-4 text-xs text-ink-muted">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-numeric text-[11px]">
            {renderFooterAddress('Hook', manifest.leashHook)}
            {renderFooterAddress('Backtester', manifest.backtester)}
            {renderFooterAddress('Router', manifest.swapRouter)}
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
