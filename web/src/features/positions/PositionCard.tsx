import { Check, ChevronDown, Shield, Zap } from 'lucide-react';
import { useId } from 'react';
import { ClosedBlockWait, TxError, TxProgress, TxSuccess, txBusyLabel } from '../../app/states';
import { Usd } from '../../app/Usd';
import { type HydratedPosition, isPositionOwner, positionGain, useTransaction } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { displayTickRange } from '../../lib/display';
import { explorerAddressUrl, shortAddress } from '../../lib/format';
import { getStrategyMetaByAddress } from '../../lib/strategies';
import { Button, Card, Chip, Mono, RangeTrack, StatTile, Trend } from '../../ui';
import { useWallet } from '../../wallet';
import {
  autoRebalanceRun,
  isActionOnPosition,
  type PositionRun,
  parsePositionActionKey,
  pokeRun,
  positionActionKey,
} from './positionSteps';
import {
  compactSummary,
  guardrailChips,
  idleAmountText,
  movesText,
  type PositionStatus,
  positionStatus,
  rangeTrackView,
  worthView,
} from './positionView';

export type PositionDialogKind = 'rails' | 'migrate' | 'withdraw';

export interface PositionCardProps {
  position: HydratedPosition;
  /** The pool's latest tick, or null while it is not known. */
  price: number | null;
  /** Opens one of the owner's dialogs for this position. */
  onOpenDialog: (kind: PositionDialogKind, position: HydratedPosition) => void;
  /**
   * For somebody else's position: start with the range, worth and guardrails on show. The
   * read-only list of live positions does; a position pinned next to your own stays compact.
   */
  detailsOpen?: boolean;
}

/** The short name of a strategy contract; an unknown contract keeps its address in the name. */
export function strategyLabel(
  strategy: HydratedPosition['strategy'],
  lookup: ReturnType<typeof useNetwork>['strategyLookup'],
): string {
  const meta = getStrategyMetaByAddress(strategy, lookup);
  return lookup.has(strategy.toLowerCase()) ? meta.shortName : meta.name;
}

/**
 * One position. The owner gets the full card with every action; anyone else gets the compact
 * row with "Rebalance now", and the same figures behind a disclosure.
 */
export function PositionCard({
  position,
  price,
  onOpenDialog,
  detailsOpen = false,
}: PositionCardProps) {
  const wallet = useWallet();
  const mine = isPositionOwner(position, wallet.address);
  return mine ? (
    <OwnCard position={position} price={price} onOpenDialog={onOpenDialog} />
  ) : (
    <OtherCard position={position} price={price} detailsOpen={detailsOpen} />
  );
}

/* -------------------------------------------------------------------------- */
/* Shared pieces                                                               */
/* -------------------------------------------------------------------------- */

function Heading({
  position,
  mine,
  headingId,
}: {
  position: HydratedPosition;
  mine: boolean;
  headingId: string;
}) {
  const { manifest, strategyLookup } = useNetwork();
  const strategyUrl = explorerAddressUrl(manifest.explorerUrl, position.strategy);
  const ownerUrl = explorerAddressUrl(manifest.explorerUrl, position.owner);
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <h2 id={headingId} className="font-display text-title-lg">
        Position #{position.id.toString()}
      </h2>
      <Chip tone="neutral-strong" href={strategyUrl ?? undefined} external>
        {strategyLabel(position.strategy, strategyLookup)}
        {strategyUrl ? <span className="sr-only"> strategy contract, on the explorer</span> : null}
      </Chip>
      {position.autoRebalance ? (
        <Chip tone="lime">On autopilot</Chip>
      ) : (
        <Chip tone="outline">Manual</Chip>
      )}
      {mine ? (
        <Chip tone="info">Yours</Chip>
      ) : (
        <Chip tone="neutral" weight="normal" href={ownerUrl ?? undefined} external>
          Owner
          <Mono size={13} className="ml-1.5">
            {shortAddress(position.owner)}
          </Mono>
        </Chip>
      )}
    </div>
  );
}

function StatusChip({ status }: { status: PositionStatus }) {
  if (status.kind === 'move-ready') {
    return (
      <Chip
        tone="info"
        size="lg"
        icon={<Zap size={16} strokeWidth={2.2} aria-hidden="true" />}
        className="tabular-nums"
      >
        {status.text}
      </Chip>
    );
  }
  if (status.kind === 'blocked') {
    return (
      <Chip
        tone="warning"
        size="lg"
        icon={<Shield size={16} strokeWidth={2.2} aria-hidden="true" />}
        className="tabular-nums"
      >
        {status.text}
      </Chip>
    );
  }
  if (status.kind === 'waiting') return <ClosedBlockWait />;
  if (status.kind === 'settled-moved') {
    return (
      <Chip
        tone="positive"
        size="lg"
        icon={<Check size={16} strokeWidth={2.6} aria-hidden="true" />}
      >
        {status.text}
      </Chip>
    );
  }
  return (
    <Chip tone="neutral" size="lg">
      {status.text}
    </Chip>
  );
}

/** The next step for a position that waits on a closed block; the chips say the rest. */
function StatusNote({ status }: { status: PositionStatus }) {
  if (status.kind === 'waiting') {
    return <p className="text-ink-2 text-sm">Swap once more, then retry.</p>;
  }
  return null;
}

function Track({
  position,
  price,
  mine,
}: {
  position: HydratedPosition;
  price: number | null;
  mine: boolean;
}) {
  const view = rangeTrackView(position, price, mine);
  return (
    <RangeTrack
      describe={view.describe}
      range={view.range}
      benchmark={view.benchmark}
      proposed={view.proposed}
      price={view.price}
      priceLabel={view.priceLabel}
      labels={view.labels}
    />
  );
}

function Tiles({ position }: { position: HydratedPosition }) {
  const { manifest } = useNetwork();
  const { token0Symbol, token1Symbol } = manifest.demoPool;
  const worth = worthView(position);
  const gain = positionGain(position);
  return (
    <div className="grid-fit-[210px] gap-3">
      <StatTile
        size="md"
        label="Range now"
        value={displayTickRange(position.tickLower, position.tickUpper)}
        sub={movesText(position)}
      />
      <StatTile
        size="md"
        label="Benchmark (did nothing)"
        value={displayTickRange(position.benchLower, position.benchUpper)}
        sub={`Idle: ${idleAmountText(position.idle0)} ${token0Symbol} · ${idleAmountText(position.idle1)} ${token1Symbol}`}
      />
      <StatTile
        size="md"
        label={`Worth vs benchmark (${token1Symbol})`}
        value={
          <>
            {worth.actual} <span className="font-medium text-ink-3">/ {worth.bench}</span>
          </>
        }
        sub={
          <span className="flex flex-wrap items-center gap-x-2">
            <Trend direction={worth.direction} size="sm" icon={worth.direction !== 'flat'}>
              {worth.deltaText}
            </Trend>
            <Usd amount={worth.known ? gain.actual : null} symbol={token1Symbol} srLabel="worth" />
          </span>
        }
      />
      <StatTile
        size="md"
        label="Gain above benchmark"
        value={`${worth.gainText} ${token1Symbol}`}
        unit={worth.hasGain ? <Usd amount={gain.excess} symbol={token1Symbol} signed /> : undefined}
        tone={worth.hasGain ? 'positive' : 'ink'}
        sub={`Strategy fee (${worth.feePercent}): ${worth.feeText} ${token1Symbol}`}
      />
    </div>
  );
}

function Guardrails({ position, mine }: { position: HydratedPosition; mine: boolean }) {
  const labelId = useId();
  return (
    <div className="flex flex-wrap items-center gap-2 text-caption">
      <span id={labelId} className="text-ink-3">
        {mine ? 'Your guardrails' : 'Guardrails'}
      </span>
      <ul aria-labelledby={labelId} className="flex flex-wrap items-center gap-2">
        {guardrailChips(position.rails).map((text) => (
          <li key={text} className="flex">
            <Chip tone="rule" className="tabular-nums">
              {text}
            </Chip>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** True while this button may not start anything: no contracts, or no usable wallet yet. */
function useActionsHeld(): boolean {
  const { isReady } = useNetwork();
  const wallet = useWallet();
  return !isReady || wallet.status === 'loading' || wallet.status === 'unavailable';
}

function RebalanceButton({
  position,
  status,
}: {
  position: HydratedPosition;
  status: PositionStatus;
}) {
  const { manifest } = useNetwork();
  const tx = useTransaction('positions');
  const held = useActionsHeld();
  const key = positionActionKey('poke', position.id);
  const mineRunning = tx.isRunning && tx.state.key === key;
  return (
    <Button
      variant={status.kind === 'move-ready' ? 'main' : 'plain'}
      size="sm"
      iconStart={<Zap size={16} strokeWidth={2} aria-hidden="true" />}
      busy={mineRunning}
      busyLabel={txBusyLabel(tx.state)}
      disabled={held || (tx.isRunning && !mineRunning)}
      onClick={() => void tx.run(pokeRun(manifest, position.id))}
    >
      Rebalance now
      <span className="sr-only"> position #{position.id.toString()}</span>
    </Button>
  );
}

/**
 * Progress, failure and success of a run that was started from this card. Dialog actions show
 * their progress and failure inside the dialog; the card only confirms them afterwards.
 */
function RunStatus({ position, onRetry }: { position: HydratedPosition; onRetry: PositionRun }) {
  const { manifest } = useNetwork();
  const tx = useTransaction('positions');
  const { state } = tx;
  if (!isActionOnPosition(state.key, position.id)) return null;
  const kind = parsePositionActionKey(state.key)?.kind;
  const fromCard = kind === 'poke' || kind === 'auto';

  if (state.phase === 'success') {
    return (
      <TxSuccess
        title={state.successMessage ?? 'Confirmed on-chain.'}
        hash={state.hash}
        explorerUrl={manifest.explorerUrl}
        onDismiss={tx.reset}
      />
    );
  }
  if (!fromCard) return null;
  return (
    <div className="flex flex-col gap-3">
      <TxProgress state={state} explorerUrl={manifest.explorerUrl} />
      <TxError
        error={state.error}
        onDismiss={tx.reset}
        retry={
          kind === 'poke' ? (
            <Button variant="plain" size="sm" onClick={() => void tx.run(onRetry)}>
              Try again
            </Button>
          ) : undefined
        }
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Your own position                                                           */
/* -------------------------------------------------------------------------- */

function OwnCard({ position, price, onOpenDialog }: PositionCardProps) {
  const headingId = useId();
  const { manifest } = useNetwork();
  const tx = useTransaction('positions');
  const held = useActionsHeld();
  const status = positionStatus(position, true);
  const autoKey = positionActionKey('auto', position.id);
  const autoRunning = tx.isRunning && tx.state.key === autoKey;
  const number = position.id.toString();

  return (
    <Card as="article" padding={28} className="flex flex-col gap-5.5" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading position={position} mine headingId={headingId} />
        <StatusChip status={status} />
      </div>

      <Track position={position} price={price} mine />
      <StatusNote status={status} />
      <Tiles position={position} />
      <Guardrails position={position} mine />

      <div className="flex flex-wrap items-center gap-2 border-line border-t pt-5">
        <RebalanceButton position={position} status={status} />
        <Button
          variant="plain"
          size="sm"
          busy={autoRunning}
          busyLabel={txBusyLabel(tx.state)}
          disabled={held || (tx.isRunning && !autoRunning)}
          onClick={() => void tx.run(autoRebalanceRun(manifest, position))}
        >
          {position.autoRebalance ? 'Pause autopilot' : 'Turn on autopilot'}
          <span className="sr-only"> for position #{number}</span>
        </Button>
        <Button
          variant="plain"
          size="sm"
          disabled={tx.isRunning}
          onClick={() => onOpenDialog('rails', position)}
        >
          Edit guardrails
          <span className="sr-only"> of position #{number}</span>
        </Button>
        <Button
          variant="plain"
          size="sm"
          disabled={tx.isRunning}
          onClick={() => onOpenDialog('migrate', position)}
        >
          Switch strategy
          <span className="sr-only"> of position #{number}</span>
        </Button>
        <span className="flex-auto" />
        <Button
          variant="danger"
          size="sm"
          disabled={tx.isRunning}
          onClick={() => onOpenDialog('withdraw', position)}
        >
          Withdraw
          <span className="sr-only"> position #{number}</span>
        </Button>
      </div>

      <RunStatus position={position} onRetry={pokeRun(manifest, position.id)} />
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* Somebody else's position                                                    */
/* -------------------------------------------------------------------------- */

function OtherCard({
  position,
  price,
  detailsOpen = false,
}: Omit<PositionCardProps, 'onOpenDialog'>) {
  const headingId = useId();
  const { manifest } = useNetwork();
  const status = positionStatus(position, false);

  return (
    <Card
      as="article"
      padding="none"
      className="flex flex-col gap-2 px-5 py-5 sm:px-7 sm:py-6"
      aria-labelledby={headingId}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 shrink grow basis-105 flex-col gap-2">
          <Heading position={position} mine={false} headingId={headingId} />
          <p className="text-ink-2 text-sm tabular-nums">
            {compactSummary(position, manifest.demoPool.token1Symbol, false)}
            <Usd
              amount={position.actualValue}
              symbol={manifest.demoPool.token1Symbol}
              prefix=" ·"
              srLabel="worth"
            />
          </p>
        </div>
        <RebalanceButton position={position} status={status} />
      </div>

      <details className="group" open={detailsOpen}>
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium text-cobalt text-sm hover:text-cobalt-hover [&::-webkit-details-marker]:hidden">
          <ChevronDown
            size={16}
            strokeWidth={2.2}
            aria-hidden="true"
            className="transition-transform group-open:rotate-180"
          />
          <span className="group-open:hidden">Details</span>
          <span className="hidden group-open:inline">Hide details</span>
          <span className="sr-only"> of position #{position.id.toString()}</span>
        </summary>
        <div className="flex flex-col gap-5.5 pt-3 pb-2">
          <Track position={position} price={price} mine={false} />
          <StatusNote status={status} />
          <Tiles position={position} />
          <Guardrails position={position} mine={false} />
        </div>
      </details>

      <RunStatus position={position} onRetry={pokeRun(manifest, position.id)} />
    </Card>
  );
}
