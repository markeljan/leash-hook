import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { ErrorNotice, LoadingView, NoPositions } from '../../app/states';
import { Usd } from '../../app/Usd';
import { usePositions, useTelemetry } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { Card, CardHeader, cn, StatusDot } from '../../ui';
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

function SummaryRow({ row, symbol }: { row: PositionSummaryRow; symbol: string }) {
  return (
    <li>
      <Link
        to="/positions"
        className="flex min-h-15 items-center justify-between gap-3 rounded-tile border border-line px-3.5 py-2.5 text-ink no-underline hover:border-line-strong"
      >
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-2 font-semibold">
            {row.isYours ? <StatusDot tone="lime" /> : null}
            {row.title}
          </span>
          <span className="text-caption text-ink-3">{row.sub}</span>
        </span>
        <span className="flex flex-none flex-col items-end">
          <span className={cn('font-semibold text-sm tabular-nums', DELTA_TONE[row.sign])}>
            {row.delta}
            <span className="sr-only">
              {row.sign === 'unknown' ? ' value not available' : ' compared with doing nothing'}
            </span>
          </span>
          <Usd amount={row.value} symbol={symbol} srLabel=", worth" className="text-caption" />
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
  const { isReady, chainName, strategyLookup, manifest } = useNetwork();
  const wallet = useWallet();
  const telemetry = useTelemetry();
  const positions = usePositions();
  const opened = positionsOpened(telemetry.data?.nextId);

  let body: ReactNode;
  if (!isReady) {
    body = <p className="text-ink-2 text-sm">No contracts on {chainName} yet.</p>;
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
            <SummaryRow key={String(row.id)} row={row} symbol={manifest.demoPool.token1Symbol} />
          ))}
        </ul>
        {summary.hidden > 0 ? (
          <p className="text-caption text-ink-3">+{summary.hidden} more</p>
        ) : null}
      </>
    );
  }

  return (
    <Card className="flex flex-col gap-4" aria-labelledby="overview-positions">
      <CardHeader id="overview-positions" size="sm" title="Positions in this pool" />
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
