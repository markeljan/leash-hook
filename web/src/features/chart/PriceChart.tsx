import { Check, TriangleAlert } from 'lucide-react';
import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useId,
  useLayoutEffect,
  useState,
} from 'react';
import { EmptyView } from '../../app/states';
import type { TelemetryObservation } from '../../data';
import { displayTick, displayTickPrice, displayTickRange } from '../../lib/display';
import { formatTimestamp } from '../../lib/format';
import { Chip, cn, DataTable, type DataTableColumn, Mono } from '../../ui';
import {
  buildPriceChart,
  type ChartPoint,
  COMPACT_BELOW_PX,
  COMPACT_FRAME,
  chartCountSentence,
  describePriceChart,
  nearestPointIndex,
  pointLabel,
  pointReadout,
  pointSentence,
  WIDE_FRAME,
} from './chartGeometry';

export interface PriceChartProps {
  /** Oldest first, as `useTelemetry().data.observations`. */
  observations: readonly TelemetryObservation[];
  /** `useTelemetry().data.observationCount`: how many prices the pool has recorded in all. */
  observationCount: number;
  /** The average price; `null` when the pool has none. */
  twapTick: number | null;
  /** False while the average is still the contract's stand-in value. */
  hasTwap: boolean;
  /** The range drawn as the band (the sandbox range on Overview). */
  rangeLower: number;
  rangeUpper: number;
  /** True on Unichain: adds "On Unichain that delay is about one second." */
  isUnichain?: boolean;
  /** Changes with the network, so the inspected point goes back to the latest. */
  resetKey?: string | number;
  title?: string;
  /** Heading level of the title. Default 3. */
  level?: 2 | 3;
  /** Legend text for the band. Default "Range you are comparing". */
  rangeLabel?: string;
  /** A way out for the empty state (a link to where a first price can be made). */
  emptyAction?: ReactNode;
  className?: string;
}

const TABLE_COLUMNS: readonly DataTableColumn[] = [
  { key: 'observation', header: 'Observation' },
  { key: 'time', header: 'Time' },
  { key: 'tick', header: 'Tick' },
  { key: 'price', header: 'Price' },
];

const AXIS_FONT_SIZE = 11;

/** True while the element is narrower than the compact threshold (measured before paint). */
function useIsNarrow(element: HTMLElement | null): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    if (!element) return;
    const measure = () => {
      const width = element.getBoundingClientRect().width;
      if (width > 0) setNarrow(width < COMPACT_BELOW_PX);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return narrow;
}

function ChartDot({ point, inspected }: { point: ChartPoint; inspected: boolean }) {
  // Out of range is hollow with an amber edge; the latest price is the large lime dot.
  if (point.isLatest) {
    return point.inRange ? (
      <circle
        cx={point.x}
        cy={point.y}
        r={6.5}
        className="fill-lime stroke-ink"
        strokeWidth={2.25}
      />
    ) : (
      <circle
        cx={point.x}
        cy={point.y}
        r={6.5}
        className="fill-surface stroke-warning"
        strokeWidth={2.5}
      />
    );
  }
  if (!point.inRange) {
    return (
      <circle
        cx={point.x}
        cy={point.y}
        r={inspected ? 6 : 5}
        className="fill-surface stroke-warning"
        strokeWidth={2.5}
      />
    );
  }
  return <circle cx={point.x} cy={point.y} r={inspected ? 4.8 : 3} className="fill-ink" />;
}

/**
 * The pool's recent closing prices against a range and the average price: heading with a
 * readout of the inspected price, legend, drawing, caption and the same numbers as a table.
 * Hover, tap or (with the keyboard) the arrow keys inspect a price; it starts on the latest.
 */
export function PriceChart({
  observations,
  observationCount,
  twapTick,
  hasTwap,
  rangeLower,
  rangeUpper,
  isUnichain = false,
  resetKey = '',
  title = 'Price history',
  level = 3,
  rangeLabel = 'Range you are comparing',
  emptyAction,
  className,
}: PriceChartProps) {
  const Heading = level === 2 ? 'h2' : 'h3';
  const pickerId = useId();
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const narrow = useIsNarrow(box);
  // The inspected point belongs to one network and one history length; after either changes
  // the readout is back on the latest price.
  const scope = `${resetKey}:${observations.length}:${observationCount}`;
  const [inspecting, setInspecting] = useState<{ scope: string; index: number } | null>(null);

  const chart = buildPriceChart({
    observations,
    observationCount,
    twapTick,
    rangeLower,
    rangeUpper,
    frame: narrow ? COMPACT_FRAME : WIDE_FRAME,
  });

  const heading = <Heading className="font-display text-title-xs">{title}</Heading>;

  if (chart === null) {
    return (
      <div className={cn('flex flex-col gap-3', className)}>
        {heading}
        <EmptyView art="positions" title="No prices recorded yet" level={3} actions={emptyAction}>
          No observations recorded for this pool yet. The first swap that closes in a block records
          one, and the chart starts from there.
        </EmptyView>
      </div>
    );
  }

  const { frame, points } = chart;
  const lastIndex = points.length - 1;
  const inspectedIndex =
    inspecting !== null && inspecting.scope === scope && inspecting.index <= lastIndex
      ? inspecting.index
      : null;
  const focused = points[inspectedIndex ?? lastIndex];
  const guide = inspectedIndex === null ? undefined : points[inspectedIndex];
  const range = displayTickRange(rangeLower, rangeUpper);

  function inspect(index: number) {
    if (index >= 0) setInspecting({ scope, index });
  }

  function inspectAtPointer(event: ReactPointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const x = ((event.clientX - rect.left) / rect.width) * frame.width;
    inspect(nearestPointIndex(points, x));
  }

  const hollowNote =
    chart.outOfRangeCount === 0
      ? null
      : chart.outOfRangeCount === 1
        ? ' The hollow amber dot is a block that closed outside the range.'
        : ' The hollow amber dots are blocks that closed outside the range.';

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        {heading}
        {focused ? (
          <div className="flex flex-wrap items-center gap-2">
            <Mono size={13} className="text-ink-2 tabular-nums">
              {pointReadout(focused)}
            </Mono>
            {focused.inRange ? (
              <Chip
                tone="lime-flat"
                icon={<Check size={14} strokeWidth={2.6} aria-hidden="true" />}
              >
                In range
              </Chip>
            ) : (
              <Chip
                tone="warning"
                icon={<TriangleAlert size={14} strokeWidth={2.2} aria-hidden="true" />}
              >
                Out of range
              </Chip>
            )}
          </div>
        ) : null}
      </div>

      <ul
        aria-label="Chart legend"
        className="flex flex-wrap gap-x-5 gap-y-2 text-caption text-ink-2"
      >
        <li className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-0.75 w-5 rounded-marker bg-ink" />
          Closing price of each block
        </li>
        <li className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-0 w-5 border-cobalt border-t-2 border-dashed" />
          {hasTwap || twapTick === null ? 'Average price' : 'Average price (warming up)'}
        </li>
        <li className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-3 w-5 rounded-swatch border border-lime-edge border-dashed bg-lime-band"
          />
          {rangeLabel} ({range})
        </li>
      </ul>

      <div
        ref={setBox}
        className="relative rounded-band has-focus-visible:outline-2 has-focus-visible:outline-cobalt has-focus-visible:outline-offset-2"
        onPointerMove={inspectAtPointer}
        onPointerDown={inspectAtPointer}
        onPointerLeave={(event) => {
          // A mouse that leaves goes back to the latest price; a finger that lifts keeps its pick.
          if (event.pointerType === 'mouse') setInspecting(null);
        }}
      >
        <svg
          viewBox={`0 0 ${frame.width} ${frame.height}`}
          role="img"
          aria-label={describePriceChart(chart, { twapTick, hasTwap, rangeLower, rangeUpper })}
          className="block h-auto w-full"
        >
          <rect
            x={frame.left}
            y={chart.band.top}
            width={frame.right - frame.left}
            height={chart.band.height}
            className="fill-lime"
            fillOpacity={0.3}
          />
          <path
            d={`M${frame.left} ${chart.band.top}H${frame.right}M${frame.left} ${chart.band.bottom}H${frame.right}`}
            className="fill-none stroke-lime-edge"
            strokeWidth={1.2}
            strokeDasharray="4 5"
          />
          <path
            d={chart.yLabels.map((label) => `M${frame.left} ${label.y}H${frame.right}`).join('')}
            className="fill-none stroke-line"
            strokeWidth={1}
          />
          <g className="fill-ink-3 font-mono" fontSize={AXIS_FONT_SIZE} textAnchor="end">
            {chart.yLabels.map((label) => (
              <text key={label.tick} x={frame.yLabelX} y={label.y + 4}>
                {displayTick(label.tick)}
              </text>
            ))}
          </g>
          {chart.twapY === null ? null : (
            <path
              d={`M${frame.left} ${chart.twapY}H${frame.right}`}
              className="fill-none stroke-cobalt"
              strokeWidth={2}
              strokeDasharray="7 5"
            />
          )}
          {guide ? (
            <path
              d={`M${guide.x} ${frame.top}V${frame.bottom}`}
              className="fill-none stroke-ink-3"
              strokeWidth={1}
              strokeDasharray="2 3"
            />
          ) : null}
          {points.length > 1 ? (
            <polyline
              points={chart.linePoints}
              className="fill-none stroke-ink"
              strokeWidth={2.25}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}
          {points.map((point) => (
            <ChartDot key={point.number} point={point} inspected={point.index === inspectedIndex} />
          ))}
          <g className="fill-ink-3 font-mono" fontSize={AXIS_FONT_SIZE}>
            {chart.xLabels.map((label) => (
              <text key={label.index} x={label.x} y={frame.xLabelY} textAnchor={label.anchor}>
                {pointLabel(label)}
              </text>
            ))}
          </g>
        </svg>
        {/* Keyboard and screen-reader way to inspect a price: one tab stop, arrow keys move. */}
        <label htmlFor={pickerId} className="sr-only">
          Inspect a recorded price
        </label>
        <input
          id={pickerId}
          type="range"
          className="sr-only"
          min={0}
          max={lastIndex}
          step={1}
          value={inspectedIndex ?? lastIndex}
          aria-valuetext={focused ? pointSentence(focused) : undefined}
          onChange={(event) => inspect(Number(event.target.value))}
        />
      </div>

      <p className="text-pretty text-caption text-ink-3 leading-5">
        {chartCountSentence(points.length, chart.total)} Strategies only ever see blocks that have
        closed, so a swap cannot steer a move in the same block.
        {isUnichain ? ' On Unichain that delay is about one second.' : null}
        {hollowNote}
      </p>

      <details className="border-line border-t">
        <summary className="cursor-pointer py-3 font-medium text-cobalt text-sm hover:text-cobalt-hover">
          See the raw numbers
        </summary>
        <DataTable
          className="mt-2"
          caption="Recorded prices, newest first"
          density="compact"
          rowHeader={false}
          columns={TABLE_COLUMNS}
          rows={[...points].reverse().map((point) => ({
            key: String(point.number),
            cells: [
              `#${point.number}`,
              formatTimestamp(point.timestamp),
              displayTick(point.tick),
              displayTickPrice(point.tick),
            ],
          }))}
        />
      </details>
    </div>
  );
}
