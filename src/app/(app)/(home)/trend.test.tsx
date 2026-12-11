import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Trend } from '@/domain/home';
import { TrendBlock } from './trend';

afterEach(cleanup);

const bar = (id: string, label: string, fortnight: string, tithes: bigint, offerings: bigint) => ({
  reconciliationId: id,
  label,
  fortnight,
  tithes,
  offerings,
  total: tithes + offerings,
});

/** Invented figures: never those of the pilot church. */
const TREND: Trend = {
  bars: [
    bar('r-1', '15 nov', 'Quincena del 15 de noviembre', 80_000_000n, 20_000_000n),
    bar('r-2', '30 nov', 'Quincena del 30 de noviembre', 40_000_000n, 10_000_000n),
    bar('r-3', '15 dic', 'Quincena del 15 de diciembre', 118_000_000n, 31_200_000n),
  ],
};

function show(trend: Trend = TREND) {
  render(<TrendBlock trend={trend} />);
  return screen.getByRole('region', { name: 'Tendencia' });
}

/** The bars: the legend is another list. */
const barsOf = (block: HTMLElement) => within(within(block).getByRole('list', { name: 'Últimas reuniones' })).getAllByRole('listitem');

describe('Tendencia (issue 185)', () => {
  it('draws one bar per meeting, labelled with its fortnight, oldest first', () => {
    const bars = barsOf(show());

    expect(bars.map((one) => one.textContent)).toEqual([
      expect.stringContaining('15 nov'),
      expect.stringContaining('30 nov'),
      expect.stringContaining('15 dic'),
    ]);
  });

  it('says in words what each bar holds, tithes and offerings apart', () => {
    const [first, , last] = barsOf(show());

    expect(first.getAttribute('aria-label')).toBe('Quincena del 15 de noviembre: diezmo $800.000, ofrenda $200.000, total $1.000.000');
    expect(last.getAttribute('aria-label')).toBe('Quincena del 15 de diciembre: diezmo $1.180.000, ofrenda $312.000, total $1.492.000');
  });

  it('writes the total of each bar short, so six of them fit a phone', () => {
    const totals = barsOf(show()).map((one) => one.querySelector('[data-total]')?.textContent);

    expect(totals).toEqual(['$1 M', '$500 mil', '$1,5 M']);
  });

  it('scales the bars to the biggest one, offerings on top of tithes', () => {
    const [first, second, third] = barsOf(show());
    const heights = (item: HTMLElement) => ['tithes', 'offerings'].map((part) => (item.querySelector(`[data-part="${part}"]`) as HTMLElement).style.height);

    expect(heights(third)).toEqual(['79%', '21%']);
    expect(heights(first)).toEqual(['54%', '13%']);
    expect(heights(second)).toEqual(['27%', '7%']);
  });

  it('names what the colors mean', () => {
    const legend = within(show()).getByRole('list', { name: 'Leyenda' });

    expect(within(legend).getAllByRole('listitem').map((one) => one.textContent)).toEqual(['Diezmo', 'Ofrenda']);
  });

  it('with a single meeting, draws just that bar', () => {
    const block = show({ bars: [TREND.bars[0]] });

    expect(barsOf(block)).toHaveLength(1);
  });

  it('a bar with nothing registered has no height and does not break the scale', () => {
    const block = show({ bars: [bar('r-0', '15 oct', 'Quincena del 15 de octubre', 0n, 0n), TREND.bars[1]] });
    const [empty] = barsOf(block);

    expect((empty.querySelector('[data-part="tithes"]') as HTMLElement).style.height).toBe('0%');
    expect(empty.querySelector('[data-total]')?.textContent).toBe('$0');
  });

  it('a meeting with a negative total (only reversals) writes it short with its sign and draws no height', () => {
    const block = show({
      bars: [
        bar('r-4', '15 sep', 'Quincena del 15 de septiembre', 0n, -1_333_300n),
        bar('r-5', '30 sep', 'Quincena del 30 de septiembre', -25_000_000n, 0n),
        TREND.bars[0],
      ],
    });
    const [first, second, third] = barsOf(block);
    const heights = (item: HTMLElement) => ['tithes', 'offerings'].map((part) => (item.querySelector(`[data-part="${part}"]`) as HTMLElement).style.height);

    expect([first, second, third].map((one) => one.querySelector('[data-total]')?.textContent)).toEqual(['\u2212$13 mil', '\u2212$250 mil', '$1 M']);
    expect(heights(first)).toEqual(['0%', '0%']);
    expect(heights(second)).toEqual(['0%', '0%']);
    // The accessible name keeps the full figures.
    expect(first.getAttribute('aria-label')).toBe('Quincena del 15 de septiembre: diezmo $0, ofrenda \u2212$13.333, total \u2212$13.333');
  });

  it('the totals stay inside their column: they are clipped, never wider than it', () => {
    const [first] = barsOf(show());
    const total = first.querySelector('[data-total]') as HTMLElement;

    expect(first.className).toContain('min-w-0');
    expect(total.className).toMatch(/\bmax-w-full\b/);
    expect(total.className).toMatch(/\boverflow-hidden\b/);
  });
});
