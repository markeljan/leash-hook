import { Link } from '@tanstack/react-router';
import { type FormEvent, useId, useState } from 'react';
import {
  TxError,
  TxProgress,
  TxSuccess,
  txBusyLabel,
  WalletReadinessNotice,
} from '../../app/states';
import { useTelemetry, useTransaction } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { displayTick, displayTickPrice } from '../../lib/display';
import { shortAddress } from '../../lib/format';
import { MAX_TICK, MIN_TICK } from '../../lib/guardrails';
import {
  Button,
  Card,
  CardHeader,
  Chip,
  ChoiceCard,
  Field,
  Mono,
  Notice,
  StepBadge,
  TrendIcon,
} from '../../ui';
import { useWallet } from '../../wallet';
import {
  DEFAULT_SWAP_FORM,
  isRouterAvailable,
  isValidTargetTick,
  PRESET_TICKS,
  type PresetDirection,
  type PriceNow,
  presetDirectionOf,
  priceNowOf,
  type SwapField,
  type SwapFormState,
  spendTokenOf,
  targetTickOf,
} from './model';
import { planSwap, SWAP_WALLET_LABELS } from './testnetSteps';

/** A refused attempt: which field it is about, and on which network it was made. */
interface Refusal {
  scope: string;
  field: SwapField;
  message: string;
}

const ARROW_TONE: Record<PresetDirection, string> = {
  up: 'text-positive',
  down: 'text-negative',
  same: 'text-ink-3',
};

/** What a quick target is called for assistive tech; the tile itself shows the tick and price. */
function presetName(direction: PresetDirection, tick: number): string {
  if (direction === 'same') return `Tick ${displayTick(tick)}`;
  return `Push the price ${direction} to tick ${displayTick(tick)}, price ${displayTickPrice(tick)}`;
}

/**
 * The swap simulator: quick targets that send on one tap, a typed target with a spend ceiling,
 * and the run's progress. The demo tokens are topped up and approved first when needed.
 */
export function MovePriceCard() {
  const { manifest, poolKey, isReady } = useNetwork();
  const wallet = useWallet();
  const telemetry = useTelemetry();
  const tx = useTransaction('swap');
  const { state } = tx;
  const headingId = useId();
  const quickId = useId();

  const [form, setForm] = useState<SwapFormState>(DEFAULT_SWAP_FORM);
  const [refused, setRefused] = useState<Refusal | null>(null);

  const { token0Symbol, token1Symbol } = manifest.demoPool;
  const routerAvailable = isRouterAvailable(isReady, manifest);
  const priceNow = priceNowOf(telemetry);
  const latestTick = priceNow.kind === 'live' ? priceNow.tick : null;
  const targetTick = targetTickOf(form.targetText);
  const targetIsValid = isValidTargetTick(targetTick);
  const spend = spendTokenOf(manifest, targetTick, latestTick);

  // A refusal belongs to the network it was made on (the old panel cleared it on a change).
  const scope = `${manifest.chainId}:${manifest.swapRouter}`;
  const refusal = refused !== null && refused.scope === scope ? refused : null;
  const walletBlocked = wallet.status === 'loading' || wallet.status === 'unavailable';
  const tilesBlocked = tx.isRunning || walletBlocked;

  function edit(next: Partial<SwapFormState>) {
    setForm((current) => ({ ...current, ...next }));
    setRefused(null);
  }

  function start(tick: number) {
    const plan = planSwap({ manifest, poolKey, form, targetTick: tick, latestTick, isReady });
    if (!plan.ok) {
      // A new attempt clears the previous result, as before.
      tx.reset();
      setRefused({ scope, field: plan.field, message: plan.message });
      return;
    }
    setRefused(null);
    // Never rejects; the outcome is in `tx.state`. Everything is asked again afterwards.
    void tx.run({ key: plan.key, steps: plan.steps, successMessage: plan.successMessage });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    start(targetTick);
  }

  return (
    <Card padding={28} className="flex flex-col gap-5.5" aria-labelledby={headingId}>
      <CardHeader
        id={headingId}
        size="lg"
        title="Move the price"
        aside={<PriceNowChip price={priceNow} />}
      />

      {!routerAvailable ? (
        <Notice
          tone="warning"
          title="No demo router on this network."
          announce="off"
          actions={
            <Link to="/settings" className="inline-flex min-h-11 items-center font-medium">
              Network settings
            </Link>
          }
        >
          No <Mono size={13}>DemoPoolRouter</Mono> address is configured for this deployment. Add
          one in Network settings to simulate swaps here.
        </Notice>
      ) : (
        <>
          <div className="flex flex-col gap-2.5">
            <span id={quickId} className="font-semibold">
              Pick a target. One tap swaps straight to it.
            </span>
            {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would restyle the grid; the group only names the five buttons */}
            <div role="group" aria-labelledby={quickId} className="grid-fit-[120px] gap-2">
              {PRESET_TICKS.map((tick) => {
                const direction = presetDirectionOf(tick, latestTick);
                return (
                  <ChoiceCard
                    key={tick}
                    size="tile"
                    selected={tick === targetTick}
                    disabled={tilesBlocked}
                    // The tick the pool is already at: not pressable, and the tile says why.
                    disabledReason={direction === 'same' ? 'Price now' : undefined}
                    ariaLabel={presetName(direction, tick)}
                    onSelect={() => {
                      // One tap sets the target AND sends the swap.
                      edit({ targetText: String(tick) });
                      start(tick);
                    }}
                    icon={
                      <TrendIcon
                        direction={direction === 'same' ? 'flat' : direction}
                        className={ARROW_TONE[direction]}
                      />
                    }
                    title={displayTick(tick)}
                    description={displayTickPrice(tick)}
                  />
                );
              })}
            </div>
          </div>

          <form
            noValidate
            onSubmit={submit}
            aria-labelledby={headingId}
            className="flex flex-col gap-5.5 border-line border-t pt-5"
          >
            <div className="grid-fit-[220px] gap-3">
              <Field
                label="Or type a target tick"
                name="targetTick"
                type="number"
                step={10}
                min={MIN_TICK}
                max={MAX_TICK}
                value={form.targetText}
                onChange={(event) => edit({ targetText: event.target.value })}
                helper={
                  targetIsValid
                    ? `Price ${displayTickPrice(targetTick)} ${token1Symbol} per ${token0Symbol}`
                    : 'A whole number of ticks.'
                }
                helperSize="caption"
                error={refusal?.field === 'target' ? refusal.message : undefined}
              />
              <Field
                label="Spend at most"
                name="maxAmountIn"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={form.maxInText}
                onChange={(event) => edit({ maxInText: event.target.value })}
                unit={spend.symbol}
                unitTone="strong"
                helper="A ceiling. The swap stops once the target is reached."
                helperSize="caption"
                error={refusal?.field === 'maxIn' ? refusal.message : undefined}
              />
            </div>

            <Notice tone="neutral" padding="roomy" announce="off">
              Pushing the price {spend.pushDown ? 'down' : 'up'} spends {spend.symbol}{' '}
              <Mono size={13}>({shortAddress(spend.token)})</Mono>. Pushing it{' '}
              {spend.pushDown ? 'up' : 'down'} spends {spend.otherSymbol}. If you are short, the
              demo tokens are minted for you first.
            </Notice>

            {/* Nothing, "No wallet connected", or "Wallet on the wrong network". */}
            <WalletReadinessNotice />

            <div className="flex flex-wrap items-center gap-4">
              {/* Enabled with no wallet and on a wrong chain: the runner answers both. */}
              <Button
                type="submit"
                variant="main"
                busy={tx.isRunning}
                busyLabel={txBusyLabel(state)}
                disabled={walletBlocked}
              >
                {targetIsValid ? `Swap to tick ${displayTick(targetTick)}` : 'Swap to target tick'}
              </Button>
              <span className="text-ink-3 text-sm">
                Up to 3 wallet confirmations the first time.
              </span>
            </div>
          </form>

          {refusal?.field === 'router' ? (
            <Notice tone="error" title={refusal.message} onDismiss={() => setRefused(null)} />
          ) : null}

          {/* The steps while it runs, and where it stopped when it failed. Nothing while idle. */}
          {state.phase === 'success' ? null : (
            <TxProgress
              state={state}
              explorerUrl={manifest.explorerUrl}
              walletLabels={SWAP_WALLET_LABELS}
            />
          )}

          <TxError
            error={state.error}
            onDismiss={tx.reset}
            retry={
              <Button variant="plain" size="sm" onClick={() => start(targetTick)}>
                Try again
              </Button>
            }
          />

          {state.phase === 'success' ? (
            <TxSuccess
              title={state.successMessage ?? 'Swap confirmed.'}
              hash={state.hash}
              explorerUrl={manifest.explorerUrl}
              onDismiss={tx.reset}
            >
              Prices, the comparison and positions are up to date.
            </TxSuccess>
          ) : null}

          {/* While a run's own steps are on screen they take this list's place. */}
          {state.phase === 'idle' || state.phase === 'success' ? (
            <ol
              aria-label="What one swap does"
              className="grid-fit-[170px] gap-3 border-line border-t pt-5 text-sm"
            >
              <SwapStage n={1} title="Top up">
                Mints demo {spend.symbol} if your balance is short.
              </SwapStage>
              <SwapStage n={2} title="Approve">
                Lets the demo router spend it. Once only.
              </SwapStage>
              <SwapStage n={3} title="Swap">
                Pushes the pool to your target tick.
              </SwapStage>
              <SwapStage n={4} title="The hook runs" final>
                Records the price and moves queued positions.
              </SwapStage>
            </ol>
          ) : null}
        </>
      )}
    </Card>
  );
}

function PriceNowChip({ price }: { price: PriceNow }) {
  if (price.kind === 'loading') {
    return (
      <Chip tone="neutral-strong" size="lg-tight" weight="normal">
        Reading the price…
      </Chip>
    );
  }
  if (price.kind === 'unreachable') {
    return (
      <Chip tone="warning" size="lg-tight" dot>
        Price unavailable
      </Chip>
    );
  }
  if (price.kind === 'empty') {
    return (
      <Chip tone="neutral-strong" size="lg-tight" weight="normal">
        No price recorded yet
      </Chip>
    );
  }
  return (
    <Chip tone="neutral-strong" size="lg-tight" weight="normal" className="tabular-nums">
      Price now
      <span className="font-semibold">
        tick {displayTick(price.tick)} · {displayTickPrice(price.tick)}
      </span>
    </Chip>
  );
}

function SwapStage({
  n,
  title,
  final = false,
  children,
}: {
  n: number;
  title: string;
  final?: boolean;
  children: string | (string | number)[];
}) {
  return (
    <li className="flex flex-col gap-1.5">
      <StepBadge n={n} state={final ? 'final' : 'todo'} size={26} />
      <span className="font-semibold">{title}</span>
      <span className="text-ink-3">{children}</span>
    </li>
  );
}
