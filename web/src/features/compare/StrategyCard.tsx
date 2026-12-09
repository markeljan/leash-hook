import { Trophy } from 'lucide-react';
import { useId } from 'react';
import type { ScoredCompareRow } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { displayTickRange } from '../../lib/display';
import { explorerAddressUrl, formatBpsPercent } from '../../lib/format';
import {
  AddressText,
  Card,
  Chip,
  cn,
  Figure,
  KeyValue,
  KeyValueList,
  Tooltip,
  Trend,
} from '../../ui';
import {
  deltaLine,
  directionOf,
  meterWidth,
  movesText,
  type ResultDirection,
  strategyCopy,
  trackRecordText,
  valueText,
} from './compareView';

const METER_FILL: Record<ResultDirection, string> = {
  up: 'bg-positive',
  down: 'bg-negative',
  flat: 'bg-ink-3',
};

/** One strategy's replay: what it would be worth, how it did against doing nothing, and why. */
export function StrategyCard({ row }: { row: ScoredCompareRow }) {
  const { manifest, strategyLookup } = useNetwork();
  const headingId = useId();
  const copy = strategyCopy(row.strategy, strategyLookup);
  const direction = directionOf(row.delta.sign);
  const contractUrl = explorerAddressUrl(manifest.explorerUrl, row.strategy);

  return (
    <Card
      as="article"
      variant={row.isLeader ? 'selected' : 'default'}
      padding={20}
      className="flex min-w-0 flex-col gap-4"
      aria-labelledby={headingId}
    >
      <div className="flex flex-col items-start gap-2">
        {row.isLeader ? (
          <Chip
            tone="lime"
            size="sm"
            weight="bold"
            icon={<Trophy size={14} strokeWidth={2.4} aria-hidden="true" />}
          >
            Leader
          </Chip>
        ) : (
          <Chip tone={copy.badgeTone} size="sm">
            {copy.badge}
          </Chip>
        )}
        <span className="inline-flex items-center">
          <h3 id={headingId} className="font-display text-title-sm">
            {copy.title}
          </h3>
          <Tooltip content={copy.description} label={`About ${copy.title}`} />
        </span>
      </div>

      <div className="flex flex-col gap-0.5">
        <span className="text-caption text-ink-3 leading-5.5">Would be worth</span>
        <Figure value={valueText(row.replay.strategyValue)} unit={manifest.demoPool.token1Symbol} />
        <Trend direction={direction}>{deltaLine(row.delta)}</Trend>
      </div>

      {/* The same difference as the line above, drawn relative to the largest one: decorative. */}
      <div aria-hidden="true" className="h-2 rounded-full bg-sunken">
        <div
          className={cn('h-2 rounded-full', METER_FILL[direction])}
          style={{ width: meterWidth(row.barWidthPct) }}
        />
      </div>

      <KeyValueList density="compact">
        <KeyValue label="Moves made" weight="medium">
          {movesText(row.replay.moves, row.replay.rejected, copy.known && copy.key === 'hold')}
        </KeyValue>
        <KeyValue label="Fee on gains" weight="medium">
          {formatBpsPercent(row.perfFeeBps)}
        </KeyValue>
        <KeyValue label="Ends at range" weight="medium">
          {displayTickRange(row.replay.finalLower, row.replay.finalUpper)}
        </KeyValue>
        <KeyValue label="Live record" weight="medium">
          {trackRecordText(row.liveWins, row.liveTies, row.liveLosses)}
        </KeyValue>
      </KeyValueList>

      {/* Hidden where there is no block explorer (Local Anvil), as before. */}
      {contractUrl === null ? null : (
        <span className="-my-2.75 inline-flex min-h-11 items-center self-start">
          <AddressText
            address={row.strategy}
            href={contractUrl}
            prefix="Contract"
            name={`${copy.title} contract`}
          />
        </span>
      )}
    </Card>
  );
}
