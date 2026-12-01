import { useEffect, useId, useMemo, useState } from 'react';
import { LineChart, ShieldCheck } from 'lucide-react';
import type { TelemetryObservation } from '../hooks/usePoolTelemetry';
import { formatTick, formatTickPrice, formatTimestamp } from '../lib/format';

interface TelemetryChartProps {
  observations: TelemetryObservation[];
  twapTick: number | null;
  hasTwap: boolean;
  rangeLower: number;
  rangeUpper: number;
  chainId: number;
  isReady: boolean;
  isLoading: boolean;
  errorMessage?: string;
}

const CHART_W = 760;
const CHART_H = 260;
const PAD = { top: 20, right: 20, bottom: 32, left: 56 };
const PLOT_W = CHART_W - PAD.left - PAD.right;
const PLOT_H = CHART_H - PAD.top - PAD.bottom;

export function TelemetryChart({
  observations,
  twapTick,
  hasTwap,
  rangeLower,
  rangeUpper,
  chainId,
  isReady,
  isLoading,
  errorMessage,
}: TelemetryChartProps) {
  const titleId = useId();
  const gradientId = useId();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  useEffect(() => {
    setActiveIndex(null);
  }, [observations.length, isReady]);

  const chart = useMemo(() => {
    if (observations.length === 0) return null;

    let minTick = Math.min(rangeLower, rangeUpper);
    let maxTick = Math.max(rangeLower, rangeUpper);
    for (const o of observations) {
      if (o.tick < minTick) minTick = o.tick;
      if (o.tick > maxTick) maxTick = o.tick;
    }
    if (twapTick !== null) {
      if (twapTick < minTick) minTick = twapTick;
      if (twapTick > maxTick) maxTick = twapTick;
    }

    const rawSpan = Math.max(maxTick - minTick, 120);
    const padTicks = Math.ceil(rawSpan * 0.14);
    const yMin = minTick - padTicks;
    const yMax = maxTick + padTicks;
    const ySpan = yMax - yMin;

    const toX = (idx: number) =>
      observations.length === 1
        ? PAD.left + PLOT_W / 2
        : PAD.left + (idx / (observations.length - 1)) * PLOT_W;

    const toY = (tick: number) =>
      PAD.top + PLOT_H - ((tick - yMin) / ySpan) * PLOT_H;

    const points = observations.map((obs, i) => ({
      obs,
      index: i,
      x: Number(toX(i).toFixed(1)),
      y: Number(toY(obs.tick).toFixed(1)),
      inRange: obs.tick >= rangeLower && obs.tick < rangeUpper,
    }));

    const linePath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`)
      .join(' ');

    const first = points[0]!;
    const last = points[points.length - 1]!;
    const areaPath = `${linePath} L${last.x} ${(PAD.top + PLOT_H).toFixed(1)} L${first.x} ${(PAD.top + PLOT_H).toFixed(1)} Z`;

    const yGridSteps = 4;
    const yTicks = Array.from({ length: yGridSteps + 1 }, (_, idx) => {
      const value = Math.round(yMin + (ySpan * idx) / yGridSteps);
      return {
        value,
        y: Number(toY(value).toFixed(1)),
      };
    });

    const bandTop = Number(toY(Math.max(rangeLower, rangeUpper)).toFixed(1));
    const bandBottom = Number(toY(Math.min(rangeLower, rangeUpper)).toFixed(1));
    const twapY = twapTick !== null ? Number(toY(twapTick).toFixed(1)) : null;

    return {
      points,
      linePath,
      areaPath,
      yTicks,
      bandTop,
      bandBottom,
      bandHeight: Math.max(1, Number((bandBottom - bandTop).toFixed(1))),
      twapY,
    };
  }, [observations, twapTick, rangeLower, rangeUpper]);

  const focusedPoint =
    chart && activeIndex !== null && chart.points[activeIndex]
      ? chart.points[activeIndex]
      : chart
        ? chart.points[chart.points.length - 1]
        : null;

  return (
    <section className="rounded-xl border border-border-subtle bg-panel p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <LineChart className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold tracking-tight text-ink-primary">
              Closed-Block Telemetry &amp; TWAP Band
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-ink-secondary">
            End-of-block ring buffer (<code className="font-numeric text-[11px] text-ink-primary">observe(poolId, 64)</code>) vs. active sandbox range{' '}
            <span className="font-numeric text-emerald-300">
              [{formatTick(rangeLower)}, {formatTick(rangeUpper)}]
            </span>
          </p>
        </div>

        {focusedPoint ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-xs">
            <span className="text-ink-muted">Obs #{focusedPoint.index + 1}</span>
            <span className="font-numeric text-ink-secondary">
              {formatTimestamp(focusedPoint.obs.timestamp)}
            </span>
            <span className="font-numeric font-semibold text-ink-primary">
              tick {formatTick(focusedPoint.obs.tick)}
            </span>
            <span className="font-numeric text-ink-muted">
              ({formatTickPrice(focusedPoint.obs.tick)})
            </span>
            <span
              className={`rounded px-1.5 py-0.5 font-numeric text-[10px] font-semibold ${
                focusedPoint.inRange
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              {focusedPoint.inRange ? 'IN RANGE' : 'OUT OF RANGE'}
            </span>
          </div>
        ) : null}
      </div>

      {/* Legend */}
      <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-ink-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-emerald-400" aria-hidden="true" />
          End-of-block Tick
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-0.5 w-4 border-t border-dashed border-cyan-400"
            aria-hidden="true"
          />
          TWAP ({twapTick !== null ? formatTick(twapTick) : '—'}
          {hasTwap ? '' : ' · initial'})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-4 rounded-xs border border-emerald-400/50 bg-emerald-400/15"
            aria-hidden="true"
          />
          Selected Range Band
        </span>
        <span className="inline-flex items-center gap-1 text-ink-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
          {chainId === 1301
            ? '1-block lag (1s on Unichain) · same-block swaps invisible'
            : 'Same-block swaps invisible to strategies'}
        </span>
      </div>

      {!isReady ? (
        <div className="mt-4 flex h-56 items-center justify-center rounded-lg border border-dashed border-border-subtle bg-canvas/60 px-4 text-center text-xs text-ink-secondary">
          Deploy LeashHook &amp; seed a demo pool (or configure contract overrides in RPC / Addresses) to view live telemetry.
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="mt-4 flex h-56 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/5 px-4 text-center text-xs text-rose-300"
        >
          Unable to load telemetry from RPC: {errorMessage}
        </div>
      ) : isLoading && !chart ? (
        <div className="mt-4 flex h-56 items-center justify-center rounded-lg border border-border-subtle bg-canvas/60 text-xs text-ink-secondary">
          Reading on-chain telemetry observations…
        </div>
      ) : !chart ? (
        <div className="mt-4 flex h-56 items-center justify-center rounded-lg border border-dashed border-border-subtle bg-canvas/60 text-xs text-ink-secondary">
          No observations recorded for this pool yet.
        </div>
      ) : (
        <figure className="mt-4">
          <div className="overflow-hidden rounded-lg border border-border-subtle bg-canvas/80 p-2">
            <svg
              role="img"
              aria-labelledby={titleId}
              viewBox={`0 0 ${CHART_W} ${CHART_H}`}
              className="block h-auto w-full select-none"
              onMouseLeave={() => setActiveIndex(null)}
            >
              <title id={titleId}>
                Pool tick history over {observations.length} closed-block observations with TWAP reference line and selected range band from {formatTick(rangeLower)} to {formatTick(rangeUpper)}
              </title>

              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34d399" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#34d399" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Horizontal gridlines + Y labels */}
              {chart.yTicks.map((t) => (
                <g key={t.value}>
                  <line
                    x1={PAD.left}
                    y1={t.y}
                    x2={CHART_W - PAD.right}
                    y2={t.y}
                    stroke="#1e293b"
                    strokeWidth="1"
                  />
                  <text
                    x={PAD.left - 8}
                    y={t.y + 4}
                    textAnchor="end"
                    fill="#64748b"
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {formatTick(t.value)}
                  </text>
                </g>
              ))}

              {/* Shaded Range Band */}
              <rect
                x={PAD.left}
                y={chart.bandTop}
                width={PLOT_W}
                height={chart.bandHeight}
                fill="rgba(52, 211, 153, 0.10)"
              />
              <line
                x1={PAD.left}
                y1={chart.bandTop}
                x2={CHART_W - PAD.right}
                y2={chart.bandTop}
                stroke="rgba(52, 211, 153, 0.5)"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <line
                x1={PAD.left}
                y1={chart.bandBottom}
                x2={CHART_W - PAD.right}
                y2={chart.bandBottom}
                stroke="rgba(52, 211, 153, 0.5)"
                strokeWidth="1"
                strokeDasharray="4 4"
              />

              {/* Area & Tick Line */}
              <path d={chart.areaPath} fill={`url(#${gradientId})`} />
              <path
                d={chart.linePath}
                fill="none"
                stroke="#34d399"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />

              {/* TWAP Reference Line */}
              {chart.twapY !== null && twapTick !== null ? (
                <g>
                  <line
                    x1={PAD.left}
                    y1={chart.twapY}
                    x2={CHART_W - PAD.right}
                    y2={chart.twapY}
                    stroke="#22d3ee"
                    strokeWidth="1.5"
                    strokeDasharray="6 4"
                  />
                  <rect
                    x={CHART_W - PAD.right - 92}
                    y={Math.max(PAD.top, chart.twapY - 19)}
                    width="90"
                    height="16"
                    rx="3"
                    fill="#083344"
                    stroke="#22d3ee"
                    strokeWidth="0.8"
                  />
                  <text
                    x={CHART_W - PAD.right - 47}
                    y={Math.max(PAD.top, chart.twapY - 19) + 11}
                    textAnchor="middle"
                    fill="#67e8f9"
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    TWAP {formatTick(twapTick)}
                  </text>
                </g>
              ) : null}

              {/* Interactive Observation Nodes */}
              {chart.points.map((pt) => {
                const isSelected = focusedPoint?.index === pt.index;
                return (
                  <g key={pt.index}>
                    {isSelected ? (
                      <line
                        x1={pt.x}
                        y1={PAD.top}
                        x2={pt.x}
                        y2={PAD.top + PLOT_H}
                        stroke="rgba(148, 163, 184, 0.28)"
                        strokeWidth="1"
                      />
                    ) : null}
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 4.5 : 2.8}
                      fill={pt.inRange ? '#34d399' : '#fbbf24'}
                      stroke="#070a0f"
                      strokeWidth="1.5"
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="11"
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setActiveIndex(pt.index)}
                    />
                  </g>
                );
              })}

              {/* X-axis start / mid / end timestamps */}
              {(() => {
                const indices = Array.from(
                  new Set([
                    0,
                    Math.floor((chart.points.length - 1) / 2),
                    chart.points.length - 1,
                  ]),
                );
                return indices.map((idx) => {
                  const pt = chart.points[idx];
                  if (!pt) return null;
                  return (
                    <text
                      key={idx}
                      x={pt.x}
                      y={CHART_H - 10}
                      textAnchor={
                        idx === 0
                          ? 'start'
                          : idx === chart.points.length - 1
                            ? 'end'
                            : 'middle'
                      }
                      fill="#64748b"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      #{idx + 1} · {formatTimestamp(pt.obs.timestamp)}
                    </text>
                  );
                });
              })()}
            </svg>
          </div>

          <figcaption className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
            <span>
              Showing {observations.length} most recent end-of-block observations (oldest → newest).
            </span>
            <details className="text-right">
              <summary className="cursor-pointer font-medium text-cyan-300 hover:text-cyan-200">
                View raw observation table
              </summary>
              <div className="mt-2 max-h-44 overflow-auto rounded-md border border-border-subtle bg-canvas text-left">
                <table className="w-full border-collapse font-numeric text-[11px]">
                  <caption className="visually-hidden">
                    Raw on-chain telemetry observations
                  </caption>
                  <thead className="bg-panel-elevated text-ink-secondary">
                    <tr>
                      <th scope="col" className="px-2.5 py-1.5 text-left">Obs</th>
                      <th scope="col" className="px-2.5 py-1.5 text-left">Timestamp</th>
                      <th scope="col" className="px-2.5 py-1.5 text-right">Tick</th>
                      <th scope="col" className="px-2.5 py-1.5 text-right">Implied Price</th>
                    </tr>
                  </thead>
                  <tbody>
                    {observations.map((o, idx) => (
                      <tr
                        key={`${o.timestamp}-${idx}`}
                        className="border-t border-border-subtle/60 text-ink-primary"
                      >
                        <th scope="row" className="px-2.5 py-1 font-normal text-ink-muted">
                          #{idx + 1}
                        </th>
                        <td className="px-2.5 py-1">{formatTimestamp(o.timestamp)}</td>
                        <td className="px-2.5 py-1 text-right">{formatTick(o.tick)}</td>
                        <td className="px-2.5 py-1 text-right">{formatTickPrice(o.tick)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </figcaption>
        </figure>
      )}
    </section>
  );
}
