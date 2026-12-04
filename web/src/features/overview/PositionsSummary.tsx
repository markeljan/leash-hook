import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { ErrorNotice, LoadingView, NoPositions } from '../../app/states';
import { usePositions, useTelemetry } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { Card, CardHeader, cn } from '../../ui';
import { useWallet } from '../../wallet';
import {
  type DeltaSign,
  type PositionSummaryRow,
  positionSummary,
  positionsOpened,
  positionsOpenedSentence,
} from './overviewModel';

const DELTA_TONE: Record<DeltaSign, string> = {
  pos: 'text-positive',
  neg: 'text-negative',
  flat: 'text-ink-2',
  unknown: 'text-ink-3',
};

function SummaryRow({ row }: { row: PositionSummaryRow }) {
  return (
    <li>
      <Link
        to="/positions"
        className="flex min-h-15 items-center justify-between gap-3 rounded-tile border border-line px-3.5 py-2.5 text-ink no-underline hover:border-line-strong"
      >
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold">{row.title}</span>
          <span className="text-caption text-ink-3">{row.sub}</span>
        </span>
        <span className={cn('font-semibold text-sm tabular-nums', DELTA_TONE[row.sign])}>
          {row.delta}
          <span className="sr-only">
            {row.sign === 'unknown' ? ' value not available' : ' compared with doing nothing'}
          </span>
        </span>
      </Link>
    </li>
  );
}

/**
 * A short list of positions that links to My positions: the connected wallet's own first,
 * otherwise the read-only live positions. The same query and cache as My positions.
 */
export function PositionsSummary() {
  const { isReady, chainName, strategyLookup } = useNetwork();
  const wallet = useWallet();
  const telemetry = useTelemetry();
  const positions = usePositions();
  const opened = positionsOpened(telemetry.data?.nextId);

  let body: ReactNode;
  if (!isReady) {
    body = (
      <p className="text-ink-2 text-sm">
        {chainName} has no contracts yet, so there are no positions to list.
      </p>
    );
  } else if (positions.data === undefined) {
    const failed = positions.isError || (telemetry.isError && telemetry.data === undefined);
    body = failed ? (
      <ErrorNotice error={positions.error ?? telemetry.error} />
    ) : (
      <LoadingView label="Reading positions from the chain…" shape="list" />
    );
  } else if (positions.data.positions.length === 0) {
    body = <NoPositions level={3} />;
  } else {
    const summary = positionSummary(positions.data.positions, wallet.address, strategyLookup);
    body = (
      <>
        <ul className="flex flex-col gap-2">
          {summary.rows.map((row) => (
            <SummaryRow key={String(row.id)} row={row} />
          ))}
        </ul>
        {summary.hidden > 0 ? (
          <p className="text-caption text-ink-3">And {summary.hidden} more on My positions.</p>
        ) : null}
      </>
    );
  }

  return (
    <Card className="flex flex-col gap-4" aria-labelledby="overview-positions">
      <CardHeader
        id="overview-positions"
        size="sm"
        title="Positions in this pool"
        description="Yours appear first. Anyone can look at any position."
      />
      {body}
      <div className="-my-2.75 flex flex-wrap items-center justify-between gap-x-4">
        <Link to="/positions" className="inline-flex min-h-11 items-center font-semibold text-sm">
          Manage positions
        </Link>
        {isReady && opened !== null ? (
          <span className="text-caption text-ink-3">{positionsOpenedSentence(opened)}</span>
        ) : null}
      </div>
    </Card>
  );
}
