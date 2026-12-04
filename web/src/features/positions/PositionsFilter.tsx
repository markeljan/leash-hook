import { quickPickIdsFor, usePositions } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { clearPinnedPositions, togglePinnedPosition } from '../../state';
import { Button, Chip, type PillOption, SegmentedPills } from '../../ui';
import { strategyLabel } from './PositionCard';
import { pillViews } from './positionView';

export interface PositionsFilterProps {
  /** `pinScopeOf(manifest)`. */
  scope: string;
}

/**
 * "Showing": one pill per live position (the first five) and per pinned number. A pressed pill
 * is in the list below; pressing a pill pins that position to the top, or takes its pin off.
 */
export function PositionsFilter({ scope }: PositionsFilterProps) {
  const { isReady, strategyLookup } = useNetwork();
  const positions = usePositions();
  if (!isReady) return null;

  const pills = pillViews(positions.data, quickPickIdsFor(positions.nextId), positions.pinnedIds);
  if (pills.length === 0) return null;

  const options: PillOption<string>[] = pills.map((pill) => ({
    value: pill.id.toString(),
    label: (
      <>
        <span>
          #{pill.id.toString()}
          {pill.strategy ? ` ${strategyLabel(pill.strategy, strategyLookup)}` : null}
        </span>
        {pill.autoRebalance ? (
          <Chip tone="lime-flat" size="xs">
            Auto
          </Chip>
        ) : null}
        {pill.missing ? (
          <span className="font-normal text-ink-3">not found</span>
        ) : pill.pinned ? (
          <span className="font-normal text-ink-3">pinned</span>
        ) : null}
        <span className="sr-only">
          {pill.pinned ? '. Press to take the pin off.' : '. Press to pin it to the top.'}
        </span>
      </>
    ),
  }));

  return (
    <SegmentedPills
      label="Showing"
      options={options}
      value={pills.filter((pill) => pill.shown).map((pill) => pill.id.toString())}
      onChange={(value) => togglePinnedPosition(scope, BigInt(value))}
      trailing={
        positions.pinnedIds.length > 0 ? (
          <Button
            variant="quiet"
            size="sm"
            labelSize="sm"
            onClick={() => clearPinnedPositions(scope)}
          >
            Clear pins
          </Button>
        ) : null
      }
    />
  );
}
