import { useEffect, useId, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Flame,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { maxInt256, maxUint256, parseUnits, zeroAddress, type PublicClient } from 'viem';
import { useAccount, useWriteContract } from 'wagmi';
import { demoErc20Abi, demoPoolRouterAbi } from '../generated/abis';
import type { DeploymentManifest } from '../generated/deployments';
import type { PoolKeyStruct } from '../hooks/useActiveNetwork';
import {
  decodeContractError,
  formatTick,
  isNonZeroAddress,
  shortAddress,
} from '../lib/format';
import { MAX_TICK, MIN_TICK } from '../lib/guardrails';

interface DemoSwapPanelProps {
  publicClient: PublicClient;
  manifest: DeploymentManifest;
  poolKey: PoolKeyStruct;
  isReady: boolean;
  latestTick: number | null;
  onSwapComplete: () => void;
}

const PRESET_TICKS = [-310, -130, 0, 130, 310] as const;

export function DemoSwapPanel({
  publicClient,
  manifest,
  poolKey,
  isReady,
  latestTick,
  onSwapComplete,
}: DemoSwapPanelProps) {
  const idPrefix = useId();
  const headingId = useId();
  const { address, isConnected, chainId: walletChainId } = useAccount();
  const { writeContractAsync } = useWriteContract();

  const [targetTick, setTargetTick] = useState(310);
  const [maxInText, setMaxInText] = useState('500000');
  const [isSwapping, setIsSwapping] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStatus(null);
    setError(null);
  }, [manifest.chainId, manifest.swapRouter]);

  const routerAvailable = isReady && isNonZeroAddress(manifest.swapRouter);
  const wrongNetwork = isConnected && walletChainId !== manifest.chainId;
  const zeroForOne = latestTick !== null ? targetTick < latestTick : targetTick < 0;
  const inputCurrency = zeroForOne
    ? manifest.demoPool.currency0
    : manifest.demoPool.currency1;
  const inputSymbol = zeroForOne
    ? manifest.demoPool.token0Symbol
    : manifest.demoPool.token1Symbol;

  const executeSwapToTick = async (tickTarget: number) => {
    setError(null);
    setStatus(null);

    if (!isConnected || !address) {
      setError('Connect a wallet to execute demo swaps.');
      return;
    }
    if (wrongNetwork) {
      setError(`Switch your wallet to ${manifest.network} (${manifest.chainId}) first.`);
      return;
    }
    if (!routerAvailable) {
      setError('DemoPoolRouter is not configured on this network.');
      return;
    }
    if (!Number.isInteger(tickTarget) || tickTarget < MIN_TICK || tickTarget > MAX_TICK) {
      setError(`Target tick must be an integer between ${MIN_TICK} and ${MAX_TICK}.`);
      return;
    }
    if (latestTick !== null && tickTarget === latestTick) {
      setError(`Pool is already at tick ${formatTick(tickTarget)}. Choose a different target tick.`);
      return;
    }

    let maxAmountIn: bigint;
    try {
      maxAmountIn = parseUnits(maxInText.trim() || '500000', 18);
      if (maxAmountIn <= 0n || maxAmountIn > maxInt256) {
        throw new Error('Amount out of range');
      }
    } catch {
      setError('Enter a valid positive Max Input Amount.');
      return;
    }

    const pushDown = latestTick !== null ? tickTarget < latestTick : tickTarget < 0;
    const spendToken = pushDown
      ? manifest.demoPool.currency0
      : manifest.demoPool.currency1;
    const spendSymbol = pushDown
      ? manifest.demoPool.token0Symbol
      : manifest.demoPool.token1Symbol;

    setIsSwapping(true);
    try {
      // Check balance & auto-mint demo swap funds if user wallet has low balance on demo token
      if (spendToken.toLowerCase() !== zeroAddress) {
        const [balance, allowance] = await Promise.all([
          publicClient.readContract({
            address: spendToken,
            abi: demoErc20Abi,
            functionName: 'balanceOf',
            args: [address],
          }),
          publicClient.readContract({
            address: spendToken,
            abi: demoErc20Abi,
            functionName: 'allowance',
            args: [address, manifest.swapRouter],
          }),
        ]);

        if (BigInt(balance) < maxAmountIn) {
          setStatus(`Minting demo ${spendSymbol} to cover swap ceiling…`);
          const mintHash = await writeContractAsync({
            chainId: manifest.chainId,
            address: spendToken,
            abi: demoErc20Abi,
            functionName: 'mint',
            args: [address, maxAmountIn],
          });
          await publicClient.waitForTransactionReceipt({ hash: mintHash });
        }

        if (BigInt(allowance) < maxAmountIn) {
          setStatus(`Approving ${spendSymbol} for DemoPoolRouter…`);
          const approveHash = await writeContractAsync({
            chainId: manifest.chainId,
            address: spendToken,
            abi: demoErc20Abi,
            functionName: 'approve',
            args: [manifest.swapRouter, maxUint256],
          });
          await publicClient.waitForTransactionReceipt({ hash: approveHash });
        }
      }

      setStatus(`Pushing pool to target tick ${formatTick(tickTarget)}…`);
      let swapGas = 1_400_000n;
      try {
        const estimated = await publicClient.estimateContractGas({
          account: address,
          address: manifest.swapRouter,
          abi: demoPoolRouterAbi,
          functionName: 'swapToTick',
          args: [poolKey, tickTarget, maxAmountIn],
        });
        const padded = (estimated * 12n) / 10n;
        swapGas = padded > swapGas ? padded : swapGas;
      } catch {
        // Keep defensive gas floor so keeperless _afterSwap auto-rebalances are never starved.
      }
      const swapHash = await writeContractAsync({
        chainId: manifest.chainId,
        address: manifest.swapRouter,
        abi: demoPoolRouterAbi,
        functionName: 'swapToTick',
        args: [poolKey, tickTarget, maxAmountIn],
        gas: swapGas,
      });

      setStatus('Waiting for swap confirmation & _afterSwap hook…');
      await publicClient.waitForTransactionReceipt({ hash: swapHash });
      onSwapComplete();
      setStatus(
        `Swap settled at target tick ${formatTick(tickTarget)}. Telemetry, leaderboard & positions refreshed — watch keeperless _afterSwap rebalancing!`,
      );
    } catch (err) {
      setError(decodeContractError(err));
      setStatus(null);
    } finally {
      setIsSwapping(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void executeSwapToTick(targetTick);
  };

  return (
    <section className="rounded-xl border border-border-subtle bg-panel p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 id={headingId} className="text-sm font-semibold tracking-tight text-ink-primary">
              Demo Swap Simulator (Live Keeperless Trigger)
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Push the demo pool to a target tick via <code className="font-numeric text-[11px] text-ink-primary">DemoPoolRouter.swapToTick()</code> to record new telemetry and trigger opted-in <code className="font-numeric text-[11px] text-ink-primary">_afterSwap</code> rebalances live.
          </p>
        </div>

        <span className="rounded border border-border-subtle bg-canvas px-2 py-1 font-numeric text-[11px] text-ink-secondary">
          Current:{' '}
          <strong className="text-ink-primary">
            {latestTick !== null ? formatTick(latestTick) : '—'}
          </strong>
        </span>
      </div>

      {!isReady ? (
        <div className="mt-4 flex min-h-44 items-center justify-center rounded-lg border border-dashed border-border-subtle bg-canvas/60 px-4 py-6 text-center text-xs text-ink-secondary">
          <p className="max-w-md leading-relaxed">
            {manifest.network} (Chain {manifest.chainId}) is not deployed yet. Switch to a deployed network or enter a live{' '}
            <code className="font-numeric text-ink-primary">DemoPoolRouter</code> address in{' '}
            <strong className="font-semibold text-ink-primary">RPC / Addresses</strong> to trigger live swaps.
          </p>
        </div>
      ) : !routerAvailable ? (
        <div className="mt-4 flex min-h-44 items-center justify-center rounded-lg border border-dashed border-border-subtle bg-canvas/60 px-4 py-6 text-center text-xs text-ink-secondary">
          <p className="max-w-md leading-relaxed">
            No <code className="font-numeric text-ink-primary">DemoPoolRouter</code> address is configured for this deployment. Add one under{' '}
            <strong className="font-semibold text-ink-primary">RPC / Addresses</strong> to simulate swaps here.
          </p>
        </div>
      ) : (
        <>
          {/* Preset Target Tick Buttons */}
          <div className="mt-3.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Quick Target Ticks
            </div>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {PRESET_TICKS.map((tick) => {
                const isUp = latestTick !== null ? tick > latestTick : tick > 0;
                const isSame = latestTick !== null && tick === latestTick;
                return (
                  <button
                    key={tick}
                    type="button"
                    disabled={!routerAvailable || isSwapping || isSame}
                    onClick={() => {
                      setTargetTick(tick);
                      void executeSwapToTick(tick);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-numeric text-xs font-medium transition disabled:opacity-40 ${
                      tick === targetTick
                        ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                        : 'border-border-subtle bg-canvas text-ink-primary hover:border-border-strong'
                    }`}
                  >
                    {isUp ? (
                      <ArrowUp className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <ArrowDown className="h-3 w-3 text-rose-400" aria-hidden="true" />
                    )}
                    <span>{formatTick(tick)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Swap Form */}
          <form
            aria-labelledby={headingId}
            onSubmit={handleSubmit}
            noValidate
            className="mt-4 grid grid-cols-1 gap-3 border-t border-border-subtle pt-3.5 sm:grid-cols-3 sm:items-end"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <label htmlFor={`${idPrefix}-tick`} className="text-xs text-ink-secondary">
                Custom Target Tick
              </label>
              <input
                id={`${idPrefix}-tick`}
                name="targetTick"
                type="number"
                min={MIN_TICK}
                max={MAX_TICK}
                step={10}
                value={targetTick}
                onChange={(e) => setTargetTick(Number(e.target.value))}
                className="w-full min-w-0 rounded-md border border-border-subtle bg-canvas px-3 py-1.5 font-numeric text-xs text-ink-primary focus:border-cyan-400"
              />
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label htmlFor={`${idPrefix}-maxIn`} className="text-xs text-ink-secondary">
                Max Input ({inputSymbol})
              </label>
              <input
                id={`${idPrefix}-maxIn`}
                name="maxAmountIn"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={maxInText}
                onChange={(e) => setMaxInText(e.target.value)}
                className="w-full min-w-0 rounded-md border border-border-subtle bg-canvas px-3 py-1.5 font-numeric text-xs text-ink-primary focus:border-cyan-400"
              />
            </div>

            <button
              type="submit"
              disabled={!routerAvailable || isSwapping}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              {isSwapping ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {isSwapping
                  ? 'Swapping…'
                  : `Swap → ${formatTick(targetTick)}`}
              </span>
            </button>
          </form>

          <p className="mt-2.5 text-[11px] text-ink-muted">
            Direction:{' '}
            <span className="font-numeric text-ink-secondary">
              {zeroForOne ? 'zeroForOne (tick ↓)' : 'oneForZero (tick ↑)'}
            </span>{' '}
            · Spends{' '}
            <span className="font-numeric text-ink-secondary">
              {inputSymbol} ({shortAddress(inputCurrency)})
            </span>
            . Remember: strategies act on the last <em>closed</em> block, so push one swap to record a tick and a second swap in the next block to watch keeperless <code className="font-numeric">_afterSwap</code> rebalance automatically!
          </p>
        </>
      )}

      <div role="status" aria-live="polite" aria-atomic="true">
        {status ? (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>{status}</span>
          </div>
        ) : null}
      </div>

      <div role="alert" aria-atomic="true">
        {error ? (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}
