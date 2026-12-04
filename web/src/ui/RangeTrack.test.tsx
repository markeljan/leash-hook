import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { RangeTrack } from './RangeTrack';

afterEach(cleanup);

function part(name: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-part="${name}"]`);
}

describe('RangeTrack', () => {
  test('is one image with the sentence as its name', () => {
    render(
      <RangeTrack describe="Your range runs from 0 to 100." range={{ lower: 0, upper: 100 }} />,
    );
    expect(screen.getByRole('img', { name: 'Your range runs from 0 to 100.' })).toBeTruthy();
    expect(part('range')?.style.left).toBe('25%');
    expect(part('range')?.style.width).toBe('50%');
    expect(part('price')).toBeNull();
    expect(part('benchmark')).toBeNull();
    expect(part('proposed')).toBeNull();
  });

  test('draws the price marker where the price is', () => {
    render(<RangeTrack describe="d" range={{ lower: -100, upper: 100 }} price={60} />);
    expect(part('price')?.style.left).toBe('65%');
    expect(part('price-offscale')).toBeNull();
  });

  test('a price outside the range but on the scale keeps its marker, beyond the band', () => {
    render(<RangeTrack describe="d" range={{ lower: 0, upper: 200 }} price={320} />);
    const marker = Number.parseFloat(part('price')?.style.left ?? '0');
    const band =
      Number.parseFloat(part('range')?.style.left ?? '0') +
      Number.parseFloat(part('range')?.style.width ?? '0');
    expect(marker).toBeGreaterThan(band);
    expect(part('price-offscale')).toBeNull();
  });

  test('a price far above becomes an arrow at the right edge', () => {
    render(
      <RangeTrack
        describe="d"
        range={{ lower: 0, upper: 100 }}
        price={5000}
        priceLabel="Price +5000"
      />,
    );
    expect(part('price')).toBeNull();
    expect(part('price-offscale')?.dataset.side).toBe('above');
    expect(screen.getByText('Price +5000').dataset.visible).toBe('true');
  });

  test('a price far below becomes an arrow at the left edge', () => {
    render(<RangeTrack describe="d" range={{ lower: 0, upper: 100 }} price={-5000} />);
    expect(part('price')).toBeNull();
    expect(part('price-offscale')?.dataset.side).toBe('below');
  });

  test('marks a proposed move that the rules block', () => {
    const { rerender } = render(
      <RangeTrack
        describe="d"
        range={{ lower: 0, upper: 300 }}
        proposed={{ lower: 400, upper: 900, blocked: true }}
      />,
    );
    expect(part('proposed')?.dataset.blocked).toBe('true');
    rerender(
      <RangeTrack
        describe="d"
        range={{ lower: 0, upper: 300 }}
        proposed={{ lower: 150, upper: 450 }}
      />,
    );
    expect(part('proposed')?.dataset.blocked).toBeUndefined();
  });

  test('a benchmark inside the live range is drawn on top of it, not hidden under it', () => {
    render(
      <RangeTrack
        describe="d"
        range={{ lower: -180, upper: 300 }}
        benchmark={{ lower: -120, upper: 120 }}
        price={84}
      />,
    );
    const benchmarks = document.querySelectorAll<HTMLElement>('[data-part="benchmark"]');
    expect(benchmarks.length).toBe(1);
    const benchmark = benchmarks[0] as HTMLElement;
    const range = part('range') as HTMLElement;
    expect(benchmark.dataset.onTop).toBe('true');
    // Later in the document than the lime band, so it paints over it.
    expect(
      range.compareDocumentPosition(benchmark) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Placed inside a box that is the band less 3px all round (18px of its 24px).
    const area = part('benchmark-area') as HTMLElement;
    expect(benchmark.parentElement).toBe(area);
    expect(area.style.top).toBe(`${Number.parseFloat(range.style.top) + 3}px`);
    expect(area.className).toContain('h-4.5');
    expect(area.style.left).toBe(`calc(${range.style.left} + 3px)`);
    expect(area.style.right.endsWith('+ 3px)')).toBe(true);
    expect(benchmark.className).toContain('border-dashed');
    expect(benchmark.style.left).toBe('12.5%');
    expect(benchmark.style.width).toBe('50%');
  });

  test('a benchmark that sticks out stays under the range, as the artboards draw it', () => {
    render(
      <RangeTrack
        describe="d"
        range={{ lower: 60, upper: 300 }}
        benchmark={{ lower: -120, upper: 120 }}
      />,
    );
    const benchmark = part('benchmark') as HTMLElement;
    const range = part('range') as HTMLElement;
    expect(benchmark.dataset.onTop).toBeUndefined();
    expect(part('benchmark-area')).toBeNull();
    expect(
      range.compareDocumentPosition(benchmark) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
    expect(benchmark.className).toContain('h-6');
    expect(benchmark.style.top).toBe(range.style.top);
  });

  test('default metrics of a bottom-label track: 60px box, marker at 0, rail at 14, labels at 42', () => {
    render(
      <RangeTrack
        describe="d"
        range={{ lower: -120, upper: 120 }}
        price={84}
        priceLabel="Price now +84"
        labels={[{ text: '−120', at: -120 }]}
      />,
    );
    expect(screen.getByRole('img').style.height).toBe('60px');
    expect(part('price')?.style.top).toBe('0px');
    expect(part('rail')?.style.top).toBe('14px');
    expect(part('range')?.style.top).toBe('8px');
    expect(screen.getByText('−120').style.top).toBe('42px');
  });

  test('inset: 64px box, marker at 6, rail at 20, labels at 46 (Open a position)', () => {
    render(
      <RangeTrack
        inset
        describe="d"
        range={{ lower: -120, upper: 120 }}
        price={84}
        priceLabel="Price now +84"
        labels={[{ text: '−120', at: -120 }]}
      />,
    );
    expect(screen.getByRole('img').style.height).toBe('64px');
    expect(part('price')?.style.top).toBe('6px');
    expect(part('price')?.style.height).toBe('40px');
    expect(part('rail')?.style.top).toBe('20px');
    expect(part('range')?.style.top).toBe('14px');
    expect(screen.getByText('−120').style.top).toBe('46px');
    expect(screen.getByText('Price now +84').style.top).toBe('46px');
  });

  test('inset changes nothing on a track with a top label row', () => {
    const labels = [
      { text: 'Benchmark', at: -120, row: 'top' as const },
      { text: '−120', at: -120 },
    ];
    const { rerender } = render(
      <RangeTrack describe="d" range={{ lower: 60, upper: 300 }} price={84} labels={labels} />,
    );
    const before = [
      screen.getByRole('img').style.height,
      part('rail')?.style.top,
      part('price')?.style.top,
    ];
    rerender(
      <RangeTrack
        inset
        describe="d"
        range={{ lower: 60, upper: 300 }}
        price={84}
        labels={labels}
      />,
    );
    expect([
      screen.getByRole('img').style.height,
      part('rail')?.style.top,
      part('price')?.style.top,
    ]).toEqual(before);
    expect(before).toEqual(['76px', '26px', '10px']);
  });

  test('hides a label that has no room instead of drawing it over another', () => {
    render(
      <RangeTrack
        describe="d"
        domain={{ min: -500, max: 500 }}
        range={{ lower: -20, upper: 20 }}
        price={10}
        priceLabel="Price now +10"
        labels={[
          { text: 'Lower −20', at: -20, align: 'end' },
          { text: 'Upper +20', at: 20 },
          { text: 'A label with nowhere to go at all', at: 0, align: 'center' },
        ]}
      />,
    );
    expect(screen.getByText('Price now +10').dataset.visible).toBe('true');
    expect(screen.getByText('Lower −20').dataset.visible).toBe('true');
    const loser = screen.getByText('A label with nowhere to go at all');
    expect(loser.dataset.visible).toBe('false');
    expect(loser.className).toContain('invisible');
  });
});
