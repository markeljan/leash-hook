import type { ReactNode } from 'react';
import { cn } from '../../../ui';
import { DotRow, FillGauge } from '../../../ui/charts';
import {
  type DiagramInput,
  type DiagramLayout,
  DRAWN_PARTS,
  describePart,
  layoutDiagram,
  type RailPart,
  spanStyle,
} from './guardrailGeometry';

const MOVE = 'transition-[left,width] duration-300 motion-reduce:transition-none';

/** Which band of the width strip a control is about, so hovering it lights that band. */
export type WidthFocus = 'narrowest' | 'widest' | null;

interface StripProps {
  part: RailPart;
  layout: DiagramLayout;
  compact?: boolean;
  /** The control next to it is hovered or focused. */
  active?: boolean;
  widthFocus?: WidthFocus;
}

function Rail({ compact, children }: { compact: boolean; children?: ReactNode }) {
  return (
    <span className={cn('relative block w-full rounded-full bg-sunken', compact ? 'h-1.5' : 'h-6')}>
      {children}
    </span>
  );
}

function Marker({
  at,
  tone,
  compact,
}: {
  at: number | null;
  tone: 'cobalt' | 'ink';
  compact: boolean;
}) {
  if (at === null) return null;
  return (
    <span
      className={cn(
        'absolute block w-0.5 -translate-x-1/2 rounded-marker',
        compact ? '-inset-y-0.5' : '-inset-y-1',
        tone === 'cobalt' ? 'bg-cobalt' : 'bg-ink',
      )}
      style={{ left: `${Math.round(at * 100) / 100}%` }}
    />
  );
}

/** The drawing of one rule. Spans only, so it can sit inside a button (the preset cards). */
export function RailStrip({
  part,
  layout,
  compact = false,
  active = false,
  widthFocus = null,
}: StripProps) {
  const edge = compact ? 'border' : 'border-edge';
  switch (part) {
    case 'width':
      return (
        <Rail compact={compact}>
          <span
            className={cn(
              'absolute inset-y-0 block rounded-full border-dashed bg-lime-band',
              edge,
              widthFocus === 'widest' ? 'border-select' : 'border-lime-edge',
              MOVE,
            )}
            style={spanStyle(layout.widest)}
          />
          <span
            className={cn(
              'absolute block rounded-full bg-lime',
              compact ? 'inset-y-0' : 'inset-y-1',
              widthFocus === 'narrowest' && 'outline-2 outline-select',
              MOVE,
            )}
            style={spanStyle(layout.narrowest)}
          />
          {compact ? null : (
            <span
              className={cn(
                'absolute -inset-y-1 block rounded-band border-edge border-select',
                MOVE,
              )}
              style={spanStyle(layout.range)}
            />
          )}
          <Marker at={layout.priceAt} tone="cobalt" compact={compact} />
        </Rail>
      );
    case 'drift':
      return (
        <Rail compact={compact}>
          <span
            className={cn(
              'absolute inset-y-0 block rounded-full border-dashed',
              edge,
              active ? 'border-select bg-lime-band' : 'border-lime-edge bg-lime-band/60',
              MOVE,
            )}
            style={spanStyle(layout.drift)}
          />
          <span
            className={cn(
              'absolute inset-y-0 block rounded-full bg-lime',
              !compact && 'border-edge border-select',
              MOVE,
            )}
            style={spanStyle(layout.range)}
          />
        </Rail>
      );
    case 'twap':
      return (
        <Rail compact={compact}>
          {layout.twapWindow ? (
            <span
              className={cn(
                'absolute inset-y-0 block rounded-full bg-cobalt-soft',
                edge,
                active ? 'border-cobalt' : 'border-cobalt-line',
                MOVE,
              )}
              style={spanStyle(layout.twapWindow)}
            />
          ) : null}
          {layout.twapWindow ? <Marker at={layout.twapAt} tone="cobalt" compact={compact} /> : null}
          {layout.priceAt === null ? null : (
            <span
              className={cn(
                'absolute top-1/2 block -translate-x-1/2 -translate-y-1/2 rounded-full border-select bg-lime',
                compact ? 'size-1.5 border' : 'size-3 border-edge',
              )}
              style={{ left: `${Math.round(layout.priceAt * 100) / 100}%` }}
            />
          )}
          {layout.twapWindow || compact ? null : (
            <span className="absolute inset-0 flex items-center justify-center text-ink-3 text-micro">
              Off
            </span>
          )}
        </Rail>
      );
    case 'moves':
      return layout.dots === 0 && !compact ? (
        <span className="flex h-6 items-center text-ink-3 text-micro">Paused</span>
      ) : (
        <span className={cn('flex items-center', compact ? 'h-1.5' : 'h-6')}>
          <DotRow
            count={layout.dots}
            more={layout.moreDots}
            size={compact ? 'sm' : 'md'}
            tone={active ? 'ink' : 'lime'}
          />
        </span>
      );
    case 'deploy':
      return (
        <span className={cn('flex items-center gap-2', compact ? 'h-1.5' : 'h-6')}>
          <FillGauge
            percent={layout.deployed}
            size={compact ? 'sm' : 'md'}
            tone={active ? 'ink' : 'lime'}
          />
          {compact ? null : (
            <span className="w-10 flex-none text-right font-semibold text-micro tabular-nums">
              {Math.round(layout.deployed * 100) / 100}%
            </span>
          )}
        </span>
      );
  }
}

/** One strip with its accessible sentence, for the rows of the Guardrails step. */
export function RailFigure({
  part,
  input,
  halfSpan,
  active,
  widthFocus,
}: {
  part: RailPart;
  input: DiagramInput;
  halfSpan: number;
  active: boolean;
  widthFocus?: WidthFocus;
}) {
  const layout = layoutDiagram(input, halfSpan);
  return (
    <div
      role="img"
      aria-label={describePart(part, input)}
      data-part={part}
      data-active={active ? '' : undefined}
      className={cn(
        'rounded-control px-3 py-2.5 transition-colors duration-200',
        active ? 'bg-ground' : 'bg-transparent',
      )}
    >
      <RailStrip part={part} layout={layout} active={active} widthFocus={widthFocus} />
    </div>
  );
}

/**
 * All five rules, small and stacked: the thumbnail of a preset card. Decoration (the card's
 * title names it), drawn on scales shared by every preset so they compare by size.
 */
export function GuardrailsThumb({
  input,
  spans,
}: {
  input: DiagramInput;
  spans: Record<RailPart, number>;
}) {
  return (
    <span aria-hidden="true" data-thumb="" className="flex w-28 max-w-full flex-col gap-1.5 pt-1">
      {DRAWN_PARTS.map((part) => (
        <RailStrip key={part} part={part} layout={layoutDiagram(input, spans[part])} compact />
      ))}
    </span>
  );
}
