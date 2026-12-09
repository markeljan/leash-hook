import { Link } from '@tanstack/react-router';
import { ArrowDown } from 'lucide-react';
import { useId } from 'react';
import { successLinkClass } from '../../app/states';
import { Card, cn, Mono, Tooltip } from '../../ui';

/**
 * Why it takes two swaps to see a position move: strategies only read closed blocks, so the
 * first swap records a price and the second one, a block later, moves the positions.
 */
export function RebalanceTip() {
  const headingId = useId();
  return (
    <Card variant="lime-soft" className="flex flex-col gap-4" aria-labelledby={headingId}>
      <div className="flex items-center">
        <h2 id={headingId} className="font-display text-title">
          See a rebalance happen
        </h2>
        <Tooltip
          label="Why two swaps"
          content="Strategies only read closed blocks, so it takes two swaps in two blocks."
        />
      </div>
      <ol className="flex flex-col gap-2">
        <BlockRow block="Block 1">Swap. The price is recorded.</BlockRow>
        <li aria-hidden="true" className="flex justify-center">
          <ArrowDown size={20} strokeWidth={2.2} />
        </li>
        <BlockRow block="Block 2" live>
          Swap again. Autopilot positions move.
        </BlockRow>
      </ol>
      {/* Ink, weight 600, a 44px target that takes no extra room. */}
      <Link to="/positions" className={cn(successLinkClass, 'self-start')}>
        Open My positions
      </Link>
    </Card>
  );
}

function BlockRow({
  block,
  live = false,
  children,
}: {
  block: string;
  live?: boolean;
  children: string;
}) {
  return (
    <li
      className={cn(
        'flex items-center gap-3 rounded-tile border-edge border-select px-3.5 py-3',
        live ? 'bg-lime' : 'bg-surface',
      )}
    >
      <Mono size={12} className="whitespace-nowrap font-medium">
        {block}
      </Mono>
      <span className="text-sm">{children}</span>
    </li>
  );
}
