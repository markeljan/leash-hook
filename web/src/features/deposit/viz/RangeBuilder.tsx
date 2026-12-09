import { ChevronsDownUp, ChevronsUpDown, LocateFixed } from 'lucide-react';
import {
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useLayoutEffect,
  useState,
} from 'react';
import { displayTick } from '../../../lib/display';
import { maxUsableTick, minUsableTick } from '../../../lib/guardrails';
import { formatUsd } from '../../../lib/usd';
import { Button, cn } from '../../../ui';
import {
  BUILDER_FRAME,
  BUILDER_FRAME_NARROW,
  BUILDER_NARROW_BELOW_PX,
  builderDomain,
  buildRangeBuilder,
  centerOn,
  keyStep,
  lethUsdAtTick,
  moveSide,
  pct,
  resize,
  type Side,
  shiftRange,
  tickAtY,
} from './rangeBuilderGeometry';

export interface TickPair {
  tickLower: number;
  tickUpper: number;
}

export interface RangeBuilderProps {
  /** Recorded prices, oldest first. */
  ticks: readonly number[];
  price: number | null;
  twapTick: number | null;
  tickLower: number;
  tickUpper: number;
  spacing: number;
  /** The width rules: the band turns amber outside them, the quick buttons stay inside them. */
  minWidth: number;
  maxWidth: number;
  /** USD per LETH at the price now; the handles price LETH at their own tick from it. */
  token1Usd: number | null;
  /** The accessible sentence of the drawing. */
  describe: string;
  onChange: (range: TickPair) => void;
  /** A handle lost focus: counts as a touch of the form. */
  onBlur?: () => void;
}

type Drag =
  | { kind: 'side'; side: Side; domain: readonly [number, number]; pointerId: number }
  | {
      kind: 'band';
      domain: readonly [number, number];
      pointerId: number;
      startTick: number;
      start: TickPair;
    };

/** "$1,589": whole dollars fit the handle tag. */
function wholeUsd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

/** True while the element is narrower than the narrow frame's threshold (measured before paint). */
function useIsNarrow(element: HTMLElement | null): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    if (!element) return;
    const measure = () => {
      const width = element.getBoundingClientRect().width;
      if (width > 0) setNarrow(width < BUILDER_NARROW_BELOW_PX);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return narrow;
}

const SIDE_NAME: Record<Side, string> = { lower: 'Lower bound', upper: 'Upper bound' };

/**
 * The range builder: recent prices, the average, the price now and your range as a lime band.
 * Drag a handle (or focus it and use the arrow keys) to move one side, drag the band to move both;
 * every tick snaps to the pool's spacing.
 */
export function RangeBuilder({
  ticks,
  price,
  twapTick,
  tickLower,
  tickUpper,
  spacing,
  minWidth,
  maxWidth,
  token1Usd,
  describe,
  onChange,
  onBlur,
}: RangeBuilderProps) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const range = { tickLower, tickUpper };
  const narrow = useIsNarrow(box);
  const input = {
    ticks,
    price,
    twapTick,
    tickLower,
    tickUpper,
    spacing,
    frame: narrow ? BUILDER_FRAME_NARROW : BUILDER_FRAME,
  };
  const geometry = buildRangeBuilder(input, drag?.domain ?? builderDomain(input));
  const { frame } = geometry;
  const width = tickUpper - tickLower;
  const widthOk = width >= minWidth && width <= maxWidth;
  const anchor = price ?? twapTick;
  const last = geometry.points[geometry.points.length - 1];

  function svgY(event: ReactPointerEvent): number | null {
    const rect = box?.getBoundingClientRect();
    if (!rect || rect.height <= 0) return null;
    return ((event.clientY - rect.top) / rect.height) * frame.height;
  }

  function startSide(side: Side, event: ReactPointerEvent<HTMLElement>) {
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDrag({ kind: 'side', side, domain: geometry.domain, pointerId: event.pointerId });
  }

  function startBand(event: ReactPointerEvent<HTMLElement>) {
    const y = svgY(event);
    if (y === null) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDrag({
      kind: 'band',
      domain: geometry.domain,
      pointerId: event.pointerId,
      startTick: tickAtY(y, geometry.domain, spacing, frame),
      start: range,
    });
  }

  function moveDrag(event: ReactPointerEvent<HTMLElement>) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const y = svgY(event);
    if (y === null) return;
    const tick = tickAtY(y, drag.domain, spacing, frame);
    const next =
      drag.kind === 'side'
        ? moveSide(range, drag.side, tick, spacing)
        : shiftRange(drag.start, tick - drag.startTick, spacing);
    if (next.tickLower !== tickLower || next.tickUpper !== tickUpper) onChange(next);
  }

  function endDrag(event: ReactPointerEvent<HTMLElement>) {
    if (drag?.pointerId === event.pointerId) {
      setDrag(null);
      onBlur?.();
    }
  }

  function onHandleKey(side: Side, event: KeyboardEvent<HTMLElement>) {
    const steps = keyStep(event.key, event.shiftKey);
    let next: TickPair | null = null;
    if (steps !== null) {
      const current = side === 'lower' ? tickLower : tickUpper;
      next = moveSide(range, side, current + steps * spacing, spacing);
    } else if (event.key === 'Home') {
      next = moveSide(range, side, minUsableTick(spacing), spacing);
    } else if (event.key === 'End') {
      next = moveSide(range, side, maxUsableTick(spacing), spacing);
    }
    if (!next) return;
    event.preventDefault();
    if (next.tickLower !== tickLower || next.tickUpper !== tickUpper) onChange(next);
  }

  const animate =
    drag === null ? 'transition-[top,height] duration-300 motion-reduce:transition-none' : '';
  const plotLeft = pct(frame.left, frame.width);
  const plotRight = pct(frame.width - frame.right, frame.width);
  // Inside a handle (which runs from the plot's left edge to the box's right edge).
  const lineWidth = pct(frame.right - frame.left, frame.width - frame.left);

  const handle = (side: Side) => {
    const tick = side === 'lower' ? tickLower : tickUpper;
    // The band runs bottom to top; a handle sits at its own tick even if the typed range is upside down.
    const inOrder = tickLower <= tickUpper;
    const y = (side === 'lower') === inOrder ? geometry.lowerY : geometry.upperY;
    const usd = lethUsdAtTick(tick, anchor, token1Usd);
    const valueText = `Tick ${displayTick(tick)}${usd === null ? '' : `, LETH ${formatUsd(usd)}`}`;
    return (
      <div
        role="slider"
        tabIndex={0}
        aria-label={SIDE_NAME[side]}
        aria-orientation="vertical"
        aria-valuemin={side === 'lower' ? minUsableTick(spacing) : tickLower + spacing}
        aria-valuemax={side === 'lower' ? tickUpper - spacing : maxUsableTick(spacing)}
        aria-valuenow={tick}
        aria-valuetext={valueText}
        data-handle={side}
        onKeyDown={(event) => onHandleKey(side, event)}
        onBlur={onBlur}
        onPointerDown={(event) => startSide(side, event)}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={cn(
          'group/handle -translate-y-1/2 pointer-events-auto absolute right-0 flex h-6 cursor-ns-resize touch-none items-center outline-none',
          animate,
        )}
        style={{ top: pct(y, frame.height), left: plotLeft }}
      >
        <span
          aria-hidden="true"
          className={cn(
            'h-0.5 flex-none rounded-marker',
            widthOk ? 'bg-lime-edge' : 'bg-warning',
            'group-focus-visible/handle:h-1 group-hover/handle:h-1',
          )}
          style={{ width: lineWidth }}
        />
        <span
          aria-hidden="true"
          className={cn(
            'absolute right-0 flex h-6 items-center gap-1.5 rounded-full border-edge bg-surface px-2.5 text-micro tabular-nums shadow-sticker',
            'group-focus-visible/handle:outline-2 group-focus-visible/handle:outline-(--focus-ring) group-focus-visible/handle:outline-offset-2',
            widthOk ? 'border-select' : 'border-warning',
            side === 'upper' ? '-translate-y-3.5' : 'translate-y-3.5',
          )}
        >
          <ChevronsUpDown size={12} strokeWidth={2.4} className="text-ink-3" />
          <span className="font-semibold text-ink">{displayTick(tick)}</span>
          {usd === null ? null : <span className="text-ink-3">{wholeUsd(usd)}</span>}
        </span>
      </div>
    );
  };

  const bandTop = pct(geometry.upperY, frame.height);
  const bandHeight = pct(geometry.lowerY - geometry.upperY, frame.height);

  return (
    <div className="flex flex-col gap-3">
      <div ref={setBox} className="relative select-none" data-range-builder="">
        <svg
          viewBox={`0 0 ${frame.width} ${frame.height}`}
          role="img"
          aria-label={describe}
          className="block h-auto w-full"
        >
          <path
            d={geometry.grid.map((g) => `M${frame.left} ${g.y}H${frame.right}`).join('')}
            className="fill-none stroke-line"
            strokeWidth={1}
          />
          <g className="fill-ink-3 font-mono" fontSize={11}>
            {geometry.grid.map((g) => (
              <text key={g.tick} x={frame.left + 2} y={g.y - 4}>
                {displayTick(g.tick)}
              </text>
            ))}
          </g>
          {geometry.twapY === null ? null : (
            <path
              d={`M${frame.left} ${geometry.twapY}H${frame.right}`}
              className="fill-none stroke-cobalt"
              strokeWidth={2}
              strokeDasharray="7 5"
            />
          )}
          {geometry.points.length > 1 ? (
            <polyline
              points={geometry.linePoints}
              className="fill-none stroke-ink"
              strokeWidth={2.25}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : geometry.priceY !== null ? (
            <path
              d={`M${frame.left} ${geometry.priceY}H${frame.right}`}
              className="fill-none stroke-ink-3"
              strokeWidth={1.5}
              strokeDasharray="2 4"
            />
          ) : null}
          {geometry.priceY === null ? null : (
            <circle
              cx={last ? last.x : frame.right}
              cy={geometry.priceY}
              r={6.5}
              className="fill-lime stroke-ink"
              strokeWidth={2.25}
            />
          )}
        </svg>

        {/* The band and the handles: HTML over the drawing, so they take focus and pointers. */}
        <div className="pointer-events-none absolute inset-0">
          <div
            aria-hidden="true"
            data-band=""
            onPointerDown={startBand}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className={cn(
              'pointer-events-auto absolute cursor-grab touch-none border-y border-dashed active:cursor-grabbing',
              widthOk ? 'border-lime-edge bg-lime/30' : 'border-warning bg-warning-soft/70',
              animate,
            )}
            style={{ top: bandTop, height: bandHeight, left: plotLeft, right: plotRight }}
          />
          {handle('upper')}
          {handle('lower')}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          labelSize="sm"
          disabled={anchor === null}
          onClick={() => {
            if (anchor !== null) onChange(centerOn(range, anchor, spacing, minWidth, maxWidth));
          }}
        >
          <LocateFixed size={16} strokeWidth={2.2} aria-hidden="true" />
          Center on price
        </Button>
        <Button
          variant="outline"
          size="sm"
          labelSize="sm"
          onClick={() => onChange(resize(range, -1, spacing, minWidth, maxWidth))}
        >
          <ChevronsDownUp size={16} strokeWidth={2.2} aria-hidden="true" />
          Narrower
        </Button>
        <Button
          variant="outline"
          size="sm"
          labelSize="sm"
          onClick={() => onChange(resize(range, 1, spacing, minWidth, maxWidth))}
        >
          <ChevronsUpDown size={16} strokeWidth={2.2} aria-hidden="true" />
          Wider
        </Button>
      </div>
    </div>
  );
}
