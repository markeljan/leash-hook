import { describe, expect, test } from 'vitest';
import {
  BENCHMARK_SLIVER,
  computeRangeTrack,
  estimateLabelWidth,
  LABEL_GAP,
  type LabelRequest,
  layoutRangeLabels,
  tickToPercent,
} from './rangeTrackGeometry';

describe('computeRangeTrack', () => {
  test('a lone range sits in the middle half of the track', () => {
    const g = computeRangeTrack({ range: { lower: -100, upper: 100 } });
    expect(g.domain).toEqual({ min: -200, max: 200 });
    expect(g.range).toEqual({ left: 25, width: 50 });
    expect(g.price).toBeNull();
    expect(g.benchmark).toBeNull();
    expect(g.proposed).toBeNull();
  });

  test('a price inside the range does not move the scale', () => {
    const g = computeRangeTrack({ range: { lower: -100, upper: 100 }, price: 60 });
    expect(g.domain).toEqual({ min: -200, max: 200 });
    expect(g.price).toEqual({ left: 65, offscale: null });
  });

  test('a price above the range, within reach, widens the scale and stays on it', () => {
    const g = computeRangeTrack({ range: { lower: 0, upper: 200 }, price: 320 });
    expect(g.domain).toEqual({ min: -100, max: 420 });
    expect(g.price?.offscale).toBeNull();
    expect(g.price?.left).toBeCloseTo((420 / 520) * 100, 6);
    // The marker is drawn to the right of the band, not on it.
    expect(g.price?.left ?? 0).toBeGreaterThan(g.range.left + g.range.width);
  });

  test('a price below the range, within reach, sits left of the band', () => {
    const g = computeRangeTrack({ range: { lower: 0, upper: 200 }, price: -100 });
    expect(g.domain).toEqual({ min: -200, max: 300 });
    expect(g.price).toEqual({ left: 20, offscale: null });
    expect(g.price?.left ?? 100).toBeLessThan(g.range.left);
  });

  test('a price far above is off the scale: clamped to the right edge, scale unchanged', () => {
    const g = computeRangeTrack({ range: { lower: 0, upper: 100 }, price: 5000 });
    expect(g.domain).toEqual({ min: -50, max: 150 });
    expect(g.price).toEqual({ left: 100, offscale: 'above' });
    expect(g.range).toEqual({ left: 25, width: 50 });
  });

  test('a price far below is off the scale: clamped to the left edge', () => {
    const g = computeRangeTrack({ range: { lower: 0, upper: 100 }, price: -5000 });
    expect(g.price).toEqual({ left: 0, offscale: 'below' });
  });

  test('the reach limit is one and a half spans', () => {
    const inside = computeRangeTrack({ range: { lower: 0, upper: 100 }, price: 250 });
    expect(inside.price?.offscale).toBeNull();
    expect(inside.domain).toEqual({ min: -50, max: 300 });
    const outside = computeRangeTrack({ range: { lower: 0, upper: 100 }, price: 251 });
    expect(outside.price?.offscale).toBe('above');
    expect(outside.domain).toEqual({ min: -50, max: 150 });
  });

  test('benchmark and proposed share one scale and stay inside it', () => {
    const g = computeRangeTrack({
      range: { lower: 0, upper: 300 },
      benchmark: { lower: -100, upper: 200 },
      proposed: { lower: 150, upper: 450 },
      price: 320,
    });
    expect(g.domain).toEqual({ min: -250, max: 600 });
    for (const band of [g.range, g.benchmark, g.proposed]) {
      expect(band).not.toBeNull();
      expect(band?.left ?? -1).toBeGreaterThanOrEqual(0);
      expect((band?.left ?? 0) + (band?.width ?? 0)).toBeLessThanOrEqual(100);
    }
    expect(g.benchmark?.left ?? 100).toBeLessThan(g.range.left);
    expect(g.proposed?.left ?? 0).toBeGreaterThan(g.range.left);
    expect(g.range.width).toBeCloseTo((300 / 850) * 100, 6);
  });

  test('a benchmark inside the live range is placed inside the band', () => {
    // Live position #3: benchmark -120..+120 inside range -180..+300.
    const inside = computeRangeTrack({
      range: { lower: -180, upper: 300 },
      benchmark: { lower: -120, upper: 120 },
      price: 84,
    });
    // 60 of 480 ticks from the band's left edge, 240 of 480 ticks wide.
    expect(inside.benchmarkInside?.left).toBeCloseTo(12.5, 6);
    expect(inside.benchmarkInside?.width).toBeCloseTo(50, 6);
    expect(inside.benchmark?.left ?? 0).toBeGreaterThan(inside.range.left);
    // The same range on both: nothing of the benchmark would show either.
    const same = computeRangeTrack({
      range: { lower: -120, upper: 120 },
      benchmark: { lower: -120, upper: 120 },
    });
    expect(same.benchmarkInside).toEqual({ left: 0, width: 100 });
  });

  test('a benchmark that sticks out of the live range is not covered', () => {
    const partial = computeRangeTrack({
      range: { lower: 60, upper: 300 },
      benchmark: { lower: -120, upper: 120 },
    });
    expect(partial.benchmarkInside).toBeNull();
    const wider = computeRangeTrack({
      range: { lower: -60, upper: 60 },
      benchmark: { lower: -120, upper: 120 },
    });
    expect(wider.benchmarkInside).toBeNull();
    expect(computeRangeTrack({ range: { lower: 0, upper: 100 } }).benchmarkInside).toBeNull();
  });

  test('a sliver of benchmark too thin to show its dashes still counts as covered', () => {
    // 1 tick out of a 960 tick scale is about 0.1% of the track.
    const sliver = computeRangeTrack({
      range: { lower: -119, upper: 300 },
      benchmark: { lower: -120, upper: 120 },
      domain: { min: -420, max: 540 },
    });
    expect(sliver.range.left - (sliver.benchmark?.left ?? 0)).toBeLessThan(BENCHMARK_SLIVER);
    // Clamped to the band: it starts at the band's own edge.
    expect(sliver.benchmarkInside?.left).toBe(0);
    expect(sliver.benchmarkInside?.width).toBeCloseTo((239 / 419) * 100, 6);
    // 60 ticks out of the same scale is 6.25%: visible, so it stays under the range.
    const visible = computeRangeTrack({
      range: { lower: -60, upper: 300 },
      benchmark: { lower: -120, upper: 120 },
      domain: { min: -420, max: 540 },
    });
    expect(visible.benchmarkInside).toBeNull();
  });

  test('a zero-width range that holds a zero-width benchmark fills the band', () => {
    const point = computeRangeTrack({
      range: { lower: 50, upper: 50 },
      benchmark: { lower: 50, upper: 50 },
      domain: { min: 0, max: 100 },
    });
    expect(point.benchmarkInside).toEqual({ left: 0, width: 100 });
  });

  test('inverted bounds are put in order', () => {
    const inverted = computeRangeTrack({ range: { lower: 100, upper: -100 }, price: 60 });
    const ordered = computeRangeTrack({ range: { lower: -100, upper: 100 }, price: 60 });
    expect(inverted).toEqual(ordered);
  });

  test('a fixed scale is honoured and bands are clamped to it', () => {
    const g = computeRangeTrack({
      domain: { min: 0, max: 100 },
      range: { lower: -50, upper: 50 },
      price: 150,
    });
    expect(g.domain).toEqual({ min: 0, max: 100 });
    expect(g.range).toEqual({ left: 0, width: 50 });
    expect(g.price).toEqual({ left: 100, offscale: 'above' });
  });

  test('an unusable fixed scale falls back to the derived one', () => {
    const g = computeRangeTrack({ domain: { min: 5, max: 5 }, range: { lower: -100, upper: 100 } });
    expect(g.domain).toEqual({ min: -200, max: 200 });
  });

  test('a range of zero width still gets a scale', () => {
    const g = computeRangeTrack({ range: { lower: 50, upper: 50 } });
    expect(g.domain).toEqual({ min: 49, max: 51 });
    expect(g.range).toEqual({ left: 50, width: 0 });
  });

  test('numbers that are not finite never reach the output', () => {
    const g = computeRangeTrack({
      range: { lower: Number.NaN, upper: 10 },
      benchmark: { lower: 0, upper: Number.POSITIVE_INFINITY },
      price: Number.POSITIVE_INFINITY,
    });
    expect(g.price).toBeNull();
    expect(g.benchmark).toBeNull();
    for (const value of [g.domain.min, g.domain.max, g.range.left, g.range.width]) {
      expect(Number.isFinite(value)).toBe(true);
    }
  });
});

describe('tickToPercent', () => {
  test('maps and clamps', () => {
    const domain = { min: 0, max: 200 };
    expect(tickToPercent(50, domain)).toBe(25);
    expect(tickToPercent(-10, domain)).toBe(0);
    expect(tickToPercent(900, domain)).toBe(100);
  });

  test('an empty scale puts everything in the middle', () => {
    expect(tickToPercent(7, { min: 3, max: 3 })).toBe(50);
  });
});

function label(partial: Partial<LabelRequest> & Pick<LabelRequest, 'id' | 'anchor' | 'width'>) {
  return { align: 'start', row: 'bottom', priority: 0, ...partial } satisfies LabelRequest;
}

/** No two visible labels of a row overlap (gap included) and every visible label is inside the track. */
function expectClean(labels: readonly LabelRequest[], trackWidth: number) {
  const placements = layoutRangeLabels(labels, trackWidth);
  const visible = placements
    .map((placement, index) => ({ placement, request: labels[index] as LabelRequest }))
    .filter((entry) => entry.placement.visible);
  for (const { placement, request } of visible) {
    expect(placement.left).toBeGreaterThanOrEqual(0);
    expect(placement.left + request.width).toBeLessThanOrEqual(trackWidth + 1e-9);
  }
  for (let a = 0; a < visible.length; a += 1) {
    for (let b = a + 1; b < visible.length; b += 1) {
      const first = visible[a];
      const second = visible[b];
      if (!first || !second || first.request.row !== second.request.row) continue;
      const apart =
        first.placement.left + first.request.width + LABEL_GAP <= second.placement.left + 1e-9 ||
        second.placement.left + second.request.width + LABEL_GAP <= first.placement.left + 1e-9;
      expect(apart, `${first.request.id} and ${second.request.id} overlap`).toBe(true);
    }
  }
  return placements;
}

describe('layoutRangeLabels', () => {
  test('labels with room keep their side of the anchor', () => {
    const placements = expectClean(
      [
        label({ id: 'a', anchor: 25, width: 60 }),
        label({ id: 'b', anchor: 75, width: 60, align: 'end', priority: 1 }),
        label({ id: 'c', anchor: 50, width: 40, align: 'center', row: 'top', priority: 2 }),
      ],
      400,
    );
    expect(placements).toEqual([
      { id: 'a', left: 100, visible: true },
      { id: 'b', left: 240, visible: true },
      { id: 'c', left: 180, visible: true },
    ]);
  });

  test('a label that would run off the track goes to the other side of its anchor', () => {
    const [right, left] = layoutRangeLabels(
      [
        label({ id: 'right', anchor: 90, width: 80, offset: 8 }),
        label({ id: 'left', anchor: 5, width: 80, align: 'end', row: 'top', priority: 1 }),
      ],
      400,
    );
    // 360 + 8 + 80 runs past 400, so it ends 8px before the anchor instead.
    expect(right).toEqual({ id: 'right', left: 272, visible: true });
    // 20 - 80 starts before 0, so it starts at the anchor instead.
    expect(left).toEqual({ id: 'left', left: 20, visible: true });
  });

  test('a label that fits on neither side is kept inside the track', () => {
    const [wide, edge] = layoutRangeLabels(
      [
        label({ id: 'wide', anchor: 50, width: 300 }),
        label({ id: 'edge', anchor: 100, width: 80, row: 'top', priority: 1, canFlip: false }),
      ],
      400,
    );
    expect(wide).toEqual({ id: 'wide', left: 100, visible: true });
    expect(edge).toEqual({ id: 'edge', left: 320, visible: true });
  });

  test('the offset keeps a label clear of its marker', () => {
    const [placement] = layoutRangeLabels(
      [label({ id: 'price', anchor: 50, width: 90, offset: 8 })],
      400,
    );
    expect(placement).toEqual({ id: 'price', left: 208, visible: true });
  });

  test('a label flips to the other side when its own side is taken', () => {
    const placements = expectClean(
      [
        label({ id: 'first', anchor: 50, width: 100 }),
        label({ id: 'second', anchor: 45, width: 80, priority: 1 }),
      ],
      400,
    );
    expect(placements[0]).toEqual({ id: 'first', left: 200, visible: true });
    expect(placements[1]).toEqual({ id: 'second', left: 100, visible: true });
  });

  test('when both sides are taken it moves beside the label that is in the way', () => {
    const placements = expectClean(
      [
        label({ id: 'first', anchor: 50, width: 100 }),
        label({ id: 'second', anchor: 52, width: 80, priority: 1 }),
      ],
      400,
    );
    expect(placements[1]).toEqual({ id: 'second', left: 112, visible: true });
  });

  test('a label with nowhere to go is hidden, not drawn on top of another', () => {
    const placements = expectClean(
      [
        label({ id: 'wide', anchor: 50, width: 180, align: 'center' }),
        label({ id: 'loser', anchor: 50, width: 60, priority: 1 }),
      ],
      200,
    );
    expect(placements[0]?.visible).toBe(true);
    expect(placements[1]?.visible).toBe(false);
  });

  test('a label that may not flip moves beside its neighbour instead', () => {
    const placements = expectClean(
      [
        label({ id: 'first', anchor: 50, width: 100 }),
        label({ id: 'fixed', anchor: 45, width: 80, priority: 1, canFlip: false }),
      ],
      400,
    );
    // Flipping would have put it at 100; without the flip it goes to the nearest free spot.
    expect(placements[1]).toEqual({ id: 'fixed', left: 112, visible: true });
  });

  test('a label whose free spots are all too far from its anchor is hidden', () => {
    const placements = layoutRangeLabels(
      [
        label({ id: 'first', anchor: 50, width: 100 }),
        label({ id: 'stuck', anchor: 60, width: 80, priority: 1 }),
      ],
      400,
    );
    expect(placements[1]?.visible).toBe(false);
  });

  test('a nudged label never strays far from its anchor', () => {
    const placements = layoutRangeLabels(
      [
        label({ id: 'wall', anchor: 50, width: 300, align: 'center' }),
        label({ id: 'far', anchor: 50, width: 40, priority: 1 }),
      ],
      600,
    );
    // The only free spots are 150px away on either side: too far, so it is hidden.
    expect(placements[1]?.visible).toBe(false);
  });

  test('the lower priority number is placed first, whatever the order', () => {
    const placements = expectClean(
      [
        label({ id: 'late', anchor: 50, width: 100, priority: 5 }),
        label({ id: 'early', anchor: 50, width: 100, priority: 0 }),
      ],
      400,
    );
    expect(placements[1]).toEqual({ id: 'early', left: 200, visible: true });
    expect(placements[0]?.left).not.toBe(200);
  });

  test('rows do not collide with each other', () => {
    const placements = layoutRangeLabels(
      [
        label({ id: 'top', anchor: 50, width: 100, row: 'top' }),
        label({ id: 'bottom', anchor: 50, width: 100, priority: 1 }),
      ],
      400,
    );
    expect(placements.map((placement) => placement.left)).toEqual([200, 200]);
    expect(placements.every((placement) => placement.visible)).toBe(true);
  });

  test('a label wider than the track, or a track with no width, hides the label', () => {
    expect(layoutRangeLabels([label({ id: 'a', anchor: 50, width: 500 })], 400)[0]?.visible).toBe(
      false,
    );
    expect(layoutRangeLabels([label({ id: 'a', anchor: 50, width: 50 })], 0)[0]?.visible).toBe(
      false,
    );
  });

  test('the result keeps the order of the input', () => {
    const placements = layoutRangeLabels(
      [
        label({ id: 'z', anchor: 10, width: 30, priority: 2 }),
        label({ id: 'y', anchor: 60, width: 30, priority: 1 }),
        label({ id: 'x', anchor: 90, width: 30, priority: 0 }),
      ],
      400,
    );
    expect(placements.map((placement) => placement.id)).toEqual(['z', 'y', 'x']);
  });

  test('visible labels never overlap, for many crowded layouts', () => {
    // A small deterministic generator, so a failure can be replayed.
    let seed = 20240607;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const aligns = ['start', 'end', 'center'] as const;
    for (let round = 0; round < 400; round += 1) {
      const trackWidth = 160 + Math.floor(random() * 700);
      const count = 2 + Math.floor(random() * 6);
      const labels: LabelRequest[] = [];
      for (let index = 0; index < count; index += 1) {
        labels.push({
          id: `l${index}`,
          anchor: Math.floor(random() * 101),
          width: 20 + Math.floor(random() * 160),
          align: aligns[Math.floor(random() * 3)] ?? 'start',
          offset: random() < 0.3 ? 8 : 0,
          row: random() < 0.25 ? 'top' : 'bottom',
          priority: index,
          canFlip: random() < 0.8,
        });
      }
      const placements = expectClean(labels, trackWidth);
      // The first label always has the whole row to itself.
      const first = labels[0] as LabelRequest;
      expect(placements[0]?.visible).toBe(first.width <= trackWidth);
    }
  });
});

describe('estimateLabelWidth', () => {
  test('grows with the text and with weight', () => {
    expect(estimateLabelWidth('')).toBe(0);
    expect(estimateLabelWidth('Price')).toBeGreaterThan(0);
    expect(estimateLabelWidth('Price now')).toBeGreaterThan(estimateLabelWidth('Price'));
    expect(estimateLabelWidth('Price now', true)).toBeGreaterThanOrEqual(
      estimateLabelWidth('Price now'),
    );
  });
});
