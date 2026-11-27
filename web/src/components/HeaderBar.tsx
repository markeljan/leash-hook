import {
  Activity,
  AlertTriangle,
  Cpu,
  Link2,
  LogOut,
  RefreshCw,
  SlidersHorizontal,
  Wallet,
  X,
} from 'lucide-react';
import { injected, useAccount, useConnect, useDisconnect, useSwitchChain } from 'wagmi';
import {
  DEPLOYMENTS,
  SUPPORTED_CHAIN_IDS,
  type DeploymentManifest,
  type SupportedChainId,
} from '../generated/deployments';
import type { PoolTelemetryData } from '../hooks/usePoolTelemetry';
import { decodeContractError, formatTick, formatTickPrice, shortAddress } from '../lib/format';

interface HeaderBarProps {
  chainId: SupportedChainId;
  onSelectChain: (id: SupportedChainId) => void;
  manifest: DeploymentManifest;
  isReady: boolean;
  hasOverride: boolean;
  onOpenSettings: () => void;
  telemetry?: PoolTelemetryData;
  telemetryLoading: boolean;
  telemetryError: boolean;
  onRefreshAll: () => void;
}

const CHAIN_LABELS: Record<SupportedChainId, string> = {
  31337: 'Local Anvil',
  1301: 'Unichain Sepolia',
};

export function HeaderBar({
  chainId,
  onSelectChain,
  manifest,
  isReady,
  hasOverride,
  onOpenSettings,
  telemetry,
  telemetryLoading,
  telemetryError,
  onRefreshAll,
}: HeaderBarProps) {
  const { address, isConnected, chainId: walletChainId } = useAccount();
  const {
    connect,
    connectors,
    isPending: isConnecting,
    error: connectError,
    reset: resetConnect,
  } = useConnect();
  const { disconnect } = useDisconnect();
  const {
    switchChain,
    isPending: isSwitching,
    error: switchError,
    reset: resetSwitch,
  } = useSwitchChain();

  const wrongWalletNetwork = isConnected && walletChainId !== chainId;
  const walletError = switchError ?? connectError;
  const walletErrorMessage = walletError
    ? walletError.message.toLowerCase().includes('provider not found')
      ? 'No browser wallet detected. Install MetaMask or Rabby to send transactions (read-only telemetry & backtesting work without a wallet).'
      : decodeContractError(walletError)
    : null;

  const handleSelectChain = (id: SupportedChainId) => {
    resetConnect();
    resetSwitch();
    onSelectChain(id);
  };

  const handleConnect = () => {
    resetConnect();
    resetSwitch();
    connect({ connector: connectors[0] ?? injected() });
  };

  const handleSwitchChain = () => {
    resetSwitch();
    switchChain({ chainId });
  };

  const statusTone = !isReady
    ? {
        dot: 'bg-amber-400',
        text: 'text-amber-300',
        label: 'Awaiting Deployment',
      }
    : telemetryError
      ? {
          dot: 'bg-rose-400',
          text: 'text-rose-300',
          label: 'RPC Offline',
        }
      : {
          dot: 'bg-emerald-400',
          text: 'text-emerald-300',
          label: 'Live Telemetry',
        };

  return (
    <header className="sticky top-0 z-30 border-b border-border-subtle bg-canvas/90 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 shadow-[0_0_24px_rgba(52,211,153,0.16)]"
              aria-hidden="true"
            >
              <Link2 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-ink-primary">
                  Leash
                </h1>
                <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-numeric text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                  Uniswap v4 Hook
                </span>
              </div>
              <p className="text-xs text-ink-secondary">
                Zero-Swap Keeperless LP Strategy Delegation
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Network Switcher */}
            <nav
              aria-label="Network selector"
              className="inline-flex rounded-lg border border-border-subtle bg-panel p-0.5"
            >
              {SUPPORTED_CHAIN_IDS.map((id) => {
                const selected = id === chainId;
                const deployed =
                  id === chainId ? manifest.deployed : DEPLOYMENTS[id].deployed;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleSelectChain(id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                      selected
                        ? 'bg-panel-elevated text-ink-primary shadow-sm ring-1 ring-border-strong'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        deployed ? 'bg-emerald-400' : 'bg-slate-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{CHAIN_LABELS[id]}</span>
                    <span className="font-numeric text-[10px] text-ink-muted">
                      {id}
                    </span>
                    <span className="visually-hidden">
                      {deployed ? ' (deployed)' : ' (awaiting deployment)'}
                    </span>
                  </button>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={onOpenSettings}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                hasOverride
                  ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                  : 'border-border-subtle bg-panel text-ink-secondary hover:border-border-strong hover:text-ink-primary'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{hasOverride ? 'Overrides Active' : 'RPC / Addresses'}</span>
            </button>

            {/* Wallet Controls */}
            {isConnected && address ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {wrongWalletNetwork ? (
                  <button
                    type="button"
                    disabled={isSwitching}
                    onClick={handleSwitchChain}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-60"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isSwitching
                        ? 'Switching…'
                        : `Switch wallet to ${CHAIN_LABELS[chainId]} (${chainId})`}
                    </span>
                  </button>
                ) : null}
                <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
                  <span className="font-numeric text-emerald-200">
                    {shortAddress(address)}
                  </span>
                  <button
                    type="button"
                    onClick={() => disconnect()}
                    aria-label="Disconnect wallet"
                    className="rounded p-0.5 text-ink-secondary transition hover:text-ink-primary"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span className="hidden rounded-md border border-border-subtle bg-panel px-2 py-1 text-[11px] text-ink-secondary sm:inline-block">
                  Read-Only Mode
                </span>
                <button
                  type="button"
                  disabled={isConnecting}
                  onClick={handleConnect}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-60"
                >
                  <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isConnecting ? 'Connecting…' : 'Connect Wallet'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Wallet / Network Switch Error Live Region (always mounted for reliable AT announcement) */}
        <div role="alert" aria-atomic="true">
          {walletErrorMessage ? (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200">
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
                <span>{walletErrorMessage}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  resetConnect();
                  resetSwitch();
                }}
                aria-label="Dismiss wallet notice"
                className="rounded p-0.5 text-rose-200/80 transition hover:text-rose-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>

        {/* Live Telemetry Ticker Bar */}
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-border-subtle/70 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            <div className="inline-flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${statusTone.dot}`} aria-hidden="true" />
              <span className={`font-medium ${statusTone.text}`}>{statusTone.label}</span>
              <span className="text-ink-muted">·</span>
              <span className="font-numeric text-ink-primary">
                {manifest.demoPool.token0Symbol}/{manifest.demoPool.token1Symbol}
              </span>
              <span className="font-numeric text-ink-muted">
                {(manifest.demoPool.fee / 10_000).toFixed(2)}% · ts {manifest.demoPool.tickSpacing}
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span className="text-ink-secondary">Pool Tick</span>
              <span className="font-numeric font-semibold text-ink-primary">
                {telemetry && telemetry.latestTick !== null
                  ? formatTick(telemetry.latestTick)
                  : '—'}
              </span>
              {telemetry && telemetry.latestTick !== null ? (
                <span className="font-numeric text-[11px] text-ink-muted">
                  ({formatTickPrice(telemetry.latestTick)})
                </span>
              ) : null}
            </div>

            <div className="inline-flex items-center gap-1.5">
              <span className="text-ink-secondary">Closed-Block TWAP</span>
              <span className="font-numeric font-semibold text-cyan-300">
                {telemetry && telemetry.twapTick !== null
                  ? formatTick(telemetry.twapTick)
                  : '—'}
              </span>
              {telemetry ? (
                <span className="rounded bg-panel-elevated px-1.5 py-0.5 font-numeric text-[10px] text-ink-secondary">
                  {telemetry.hasTwap ? 'ACTIVE' : 'WARMING'}
                </span>
              ) : null}
            </div>

            <div className="inline-flex items-center gap-1.5">
              <span className="text-ink-secondary">Observations</span>
              <span className="font-numeric font-semibold text-ink-primary">
                {telemetry ? `${telemetry.observationCount} / 512` : '—'}
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span className="text-ink-secondary">Auto-Rebalance Queue</span>
              <span className="font-numeric font-semibold text-emerald-300">
                {telemetry ? telemetry.autoQueueLength : '—'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefreshAll}
            disabled={!isReady}
            aria-label="Refresh on-chain pool state"
            className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-panel px-2 py-1 text-[11px] font-medium text-ink-secondary transition hover:border-border-strong hover:text-ink-primary disabled:opacity-40"
          >
            <RefreshCw
              className={`h-3 w-3 ${telemetryLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>
    </header>
  );
}
