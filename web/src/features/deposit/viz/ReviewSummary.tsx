import { ArrowLeftRight, MoveHorizontal } from 'lucide-react';
import type { GuardrailsConfig } from '../../../lib/guardrails';
import { DotRow, FillGauge } from '../../../ui/charts';
import { describePart } from './guardrailGeometry';

function grouped(value: number): string {
  return value.toLocaleString('en-US');
}

/**
 * The range as a small band: the lime range on a rail, the price now as a cobalt tick. Decoration
 * beside the range in words.
 */
export function RangeMini({
  tickLower,
  tickUpper,
  price,
}: {
  tickLower: number;
  tickUpper: number;
  price: number | null;
}) {
  const lower = Math.min(tickLower, tickUpper);
  const upper = Math.max(tickLower, tickUpper);
  const middle = (lower + upper) / 2;
  const half = Math.max(
    60,
    ((upper - lower) / 2) * 1.8,
    price === null ? 0 : Math.abs(price - middle) * 1.25,
  );
  const at = (tick: number) => Math.min(100, Math.max(0, 50 + ((tick - middle) / half) * 50));
  const left = at(lower);
  const priceAt = price === null ? null : at(price);
  return (
    <span
      aria-hidden="true"
      data-range-mini=""
      className="relative block h-2.5 w-full rounded-full bg-sunken"
    >
      <span
        className="absolute inset-y-0 block rounded-full border border-select bg-lime transition-[left,width] duration-300 motion-reduce:transition-none"
        style={{ left: `${left}%`, width: `${at(upper) - left}%` }}
      />
      {priceAt === null ? null : (
        <span
          className="-inset-y-1 -translate-x-1/2 absolute block w-0.5 rounded-marker bg-cobalt"
          style={{ left: `${priceAt}%` }}
        />
      )}
    </span>
  );
}

/** The six rules as five small signs with their numbers; each has its sentence for screen readers. */
export function RailsIcons({
  rails,
  tickLower,
  tickUpper,
}: {
  rails: GuardrailsConfig;
  tickLower: number;
  tickUpper: number;
}) {
  const input = { rails, tickLower, tickUpper, price: null, twapTick: null };
  const item = 'inline-flex items-center gap-1.5';
  return (
    <ul aria-label="Guardrails" className="flex flex-wrap justify-end gap-x-3 gap-y-1.5 text-sm">
      <li className={item}>
        <span className="sr-only">{describePart('width', input)}</span>
        <MoveHorizontal size={14} strokeWidth={2.4} aria-hidden="true" className="text-lime-edge" />
        <span aria-hidden="true">
          {grouped(rails.minWidth)} to {grouped(rails.maxWidth)}
        </span>
      </li>
      <li className={item}>
        <span className="sr-only">{describePart('drift', input)}</span>
        <ArrowLeftRight size={14} strokeWidth={2.4} aria-hidden="true" className="text-lime-edge" />
        <span aria-hidden="true">{grouped(rails.maxDrift)}</span>
      </li>
      <li className={item}>
        <span className="sr-only">{describePart('moves', input)}</span>
        <DotRow count={Math.min(rails.maxMovesPerDay, 6)} size="sm" />
        <span aria-hidden="true">{grouped(rails.maxMovesPerDay)}/day</span>
      </li>
      <li className={item}>
        <span className="sr-only">{describePart('deploy', input)}</span>
        <FillGauge percent={rails.minDeployedBps / 100} size="sm" className="w-6" />
        <span aria-hidden="true">{rails.minDeployedBps / 100}%</span>
      </li>
      <li className={item}>
        <span className="sr-only">{describePart('twap', input)}</span>
        <span aria-hidden="true" className="h-0 w-3.5 border-cobalt border-t-2 border-dashed" />
        <span aria-hidden="true">
          {rails.maxTwapDeviation === 0 ? 'Off' : grouped(rails.maxTwapDeviation)}
        </span>
      </li>
    </ul>
  );
}
