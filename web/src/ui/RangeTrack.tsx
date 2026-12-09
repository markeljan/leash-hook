import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from './cn';
import {
  computeRangeTrack,
  estimateLabelWidth,
  type LabelRequest,
  layoutRangeLabels,
  type RangeTrackInput,
  type TickRange,
  tickToPercent,
} from './rangeTrackGeometry';

export type RangeTrackLabelTone = 'ink' | 'body' | 'muted' | 'cobalt' | 'warning';

export interface RangeTrackLabel {
  text: string;
  /** The tick this label belongs to. */
  at: number;
  /** 'start': the label begins at the tick (default). 'end': it ends there. 'center': centred on it. */
  align?: 'start' | 'end' | 'center';
  /** Under the track (default) or above it. */
  row?: 'top' | 'bottom';
  /** ink (default), body = ink-2, muted = ink-3, cobalt, warning. */
  tone?: RangeTrackLabelTone;
  /** Weight 600. */
  strong?: boolean;
}

export interface RangeTrackProps extends Omit<RangeTrackInput, 'proposed'> {
  /** A proposed move, drawn as a dashed cobalt outline. `blocked` draws it in the warning colour. */
  proposed?: (TickRange & { blocked?: boolean }) | null;
  /** One full sentence that says what the track shows. It is the accessible name. */
  describe: string;
  /** Tick and band labels. Earlier entries win when two labels would collide; the loser is hidden. */
  labels?: readonly RangeTrackLabel[];
  /** Label beside the price marker ("Price now" and the tick). It has the highest priority. */
  priceLabel?: string;
  /**
   * For a track without a top label row: 6px of air above the marker, as drawn on Open a position
   * (64px box, marker at 6px, rail at 20px, labels at 46px). Default false: the 60px track of the
   * design system board, marker flush with the top. A track with a top row ignores it.
   */
  inset?: boolean;
  className?: string;
}

const LABEL_TONE: Record<RangeTrackLabelTone, string> = {
  ink: 'text-ink',
  body: 'text-ink-2',
  muted: 'text-ink-3',
  cobalt: 'text-cobalt',
  warning: 'text-warning',
};

/** Track width assumed before the browser has measured the real one (and in tests). */
const FALLBACK_WIDTH = 560;

interface Measured {
  width: number;
  labels: Record<string, number>;
}

/** A percentage for an inline style, without float noise. */
function percent(value: number): string {
  return `${Math.round(value * 1e4) / 1e4}%`;
}

function sameMeasure(a: Measured | null, b: Measured): boolean {
  if (!a || a.width !== b.width) return false;
  const keys = Object.keys(b.labels);
  if (keys.length !== Object.keys(a.labels).length) return false;
  return keys.every((key) => a.labels[key] === b.labels[key]);
}

/**
 * A range on a tick scale: sunken rail, dashed benchmark, lime range, optional proposed move and
 * the cobalt price marker. Labels are measured and placed so that they never overlap; a price
 * outside the scale becomes an arrow at that edge. A benchmark that the live range would cover is
 * drawn on top of it, inset, so its outline stays visible.
 */
export function RangeTrack({
  range,
  benchmark,
  proposed,
  price,
  domain,
  describe,
  labels = [],
  priceLabel,
  inset = false,
  className,
}: RangeTrackProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<Measured | null>(null);
  const geometry = computeRangeTrack({ range, benchmark, proposed, price, domain });
  const labelKey = `${labels.map((label) => `${label.text}|${label.strong ? 1 : 0}`).join('\n')}\n${priceLabel ?? ''}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: labelKey stands for the label texts, the only thing that changes their width
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let cancelled = false;
    const read = () => {
      if (cancelled) return;
      const next: Measured = { width: root.clientWidth, labels: {} };
      for (const node of root.querySelectorAll<HTMLElement>('[data-label-id]')) {
        const id = node.dataset.labelId;
        if (id) next.labels[id] = node.offsetWidth;
      }
      setMeasured((previous) => (sameMeasure(previous, next) ? previous : next));
    };
    read();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
    observer?.observe(root);
    // Label widths change when the web font arrives.
    document.fonts?.ready.then(read).catch(() => {});
    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [labelKey]);

  const hasTop = labels.some((label) => label.row === 'top');
  const hasBottom = labels.some((label) => label.row !== 'top') || Boolean(priceLabel);
  // Vertical metrics follow the artboards: rail at 14px without a top row, 26px with one.
  // Inset (no top row only): everything 6px lower and the labels 2px closer, a 64px box.
  const isInset = inset && !hasTop;
  const rail = hasTop ? (geometry.proposed ? 30 : 26) : isInset ? 20 : 14;
  const markerTop = hasTop ? rail - 16 : rail - 14;
  const markerHeight = hasTop ? 44 : 40;
  const bottomLabelTop = hasTop ? rail + 30 : isInset ? rail + 26 : rail + 28;
  const height = hasBottom
    ? bottomLabelTop + 16 + (hasTop ? 4 : 2)
    : markerTop + markerHeight + (isInset ? 6 : 0);

  const trackWidth = measured && measured.width > 0 ? measured.width : FALLBACK_WIDTH;
  const requests: LabelRequest[] = [];
  const marker = geometry.price;
  if (priceLabel && marker) {
    requests.push({
      id: 'price',
      anchor: marker.left,
      width: measured?.labels.price || estimateLabelWidth(priceLabel, true),
      align: marker.offscale === 'above' ? 'end' : 'start',
      offset: marker.offscale ? 0 : 8,
      row: 'bottom',
      priority: 0,
    });
  }
  labels.forEach((label, index) => {
    const id = `l${index}`;
    requests.push({
      id,
      anchor: tickToPercent(label.at, geometry.domain),
      width: measured?.labels[id] || estimateLabelWidth(label.text, label.strong),
      align: label.align ?? 'start',
      row: label.row ?? 'bottom',
      priority: index + 1,
    });
  });
  const placements = new Map(layoutRangeLabels(requests, trackWidth).map((p) => [p.id, p]));

  const labelNode = (id: string, text: string, row: 'top' | 'bottom', classes: string) => {
    const placement = placements.get(id);
    return (
      <span
        key={id}
        data-label-id={id}
        data-visible={placement?.visible ? 'true' : 'false'}
        className={cn(
          'absolute whitespace-nowrap text-micro tabular-nums',
          classes,
          placement?.visible ? undefined : 'invisible',
        )}
        style={{ left: placement?.left ?? 0, top: row === 'top' ? 0 : bottomLabelTop }}
      >
        {text}
      </span>
    );
  };

  return (
    <div
      ref={rootRef}
      role="img"
      aria-label={describe}
      className={cn('relative w-full', className)}
      style={{ height }}
    >
      <div
        data-part="rail"
        className="absolute inset-x-0 h-3 rounded-full bg-sunken"
        style={{ top: rail }}
      />
      {geometry.benchmark && !geometry.benchmarkInside ? (
        <div
          data-part="benchmark"
          className="absolute h-6 min-w-2 rounded-band border-edge border-ink-3 border-dashed"
          style={{
            top: rail - 6,
            left: `${geometry.benchmark.left}%`,
            width: `${geometry.benchmark.width}%`,
          }}
        />
      ) : null}
      <div
        data-part="range"
        className="absolute h-6 min-w-2 rounded-band border-edge border-ink bg-lime"
        style={{
          top: rail - 6,
          left: `${geometry.range.left}%`,
          width: `${geometry.range.width}%`,
        }}
      />
      {geometry.benchmarkInside ? (
        // The live range covers the benchmark: draw it on top, inside the band. The box it is
        // placed in is the band less 3px all round, so the dashes stay clear of the band's ink
        // edge even where the two ranges share a bound.
        <div
          data-part="benchmark-area"
          className="absolute h-4.5"
          style={{
            top: rail - 3,
            left: `calc(${percent(geometry.range.left)} + 3px)`,
            right: `calc(${percent(100 - geometry.range.left - geometry.range.width)} + 3px)`,
          }}
        >
          <div
            data-part="benchmark"
            data-on-top="true"
            className="absolute inset-y-0 min-w-2 rounded-swatch border-edge border-ink border-dashed"
            style={{
              left: percent(geometry.benchmarkInside.left),
              width: percent(geometry.benchmarkInside.width),
            }}
          />
        </div>
      ) : null}
      {geometry.proposed ? (
        <div
          data-part="proposed"
          data-blocked={proposed?.blocked ? 'true' : undefined}
          className={cn(
            'absolute h-9 min-w-2 rounded-band-lg border-2 border-dashed',
            proposed?.blocked ? 'border-warning' : 'border-cobalt',
          )}
          style={{
            top: rail - 12,
            left: `${geometry.proposed.left}%`,
            width: `${geometry.proposed.width}%`,
          }}
        />
      ) : null}
      {marker && !marker.offscale ? (
        <div
          data-part="price"
          className="-translate-x-1/2 absolute w-0.75 rounded-marker bg-cobalt"
          style={{ top: markerTop, height: markerHeight, left: `${marker.left}%` }}
        />
      ) : null}
      {marker?.offscale ? (
        <span
          data-part="price-offscale"
          data-side={marker.offscale}
          className={cn(
            'absolute inline-flex text-cobalt',
            marker.offscale === 'above' ? 'right-0' : 'left-0',
          )}
          style={{ top: rail - 2 }}
        >
          {marker.offscale === 'above' ? (
            <ChevronsRight size={16} strokeWidth={2.6} />
          ) : (
            <ChevronsLeft size={16} strokeWidth={2.6} />
          )}
        </span>
      ) : null}
      {priceLabel && marker
        ? labelNode('price', priceLabel, 'bottom', 'font-semibold text-cobalt')
        : null}
      {labels.map((label, index) =>
        labelNode(
          `l${index}`,
          label.text,
          label.row ?? 'bottom',
          cn(LABEL_TONE[label.tone ?? 'ink'], label.strong && 'font-semibold'),
        ),
      )}
    </div>
  );
}
