import { describe, expect, it } from 'vitest';
import { PAGE_SIZE, pageOf } from './pagination';

const position = (item: number) => String(item).padStart(4, '0');
const newestFirst = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, index) => from - index);
const list = newestFirst(75, 1);

describe('pageOf', () => {
  it('gives the first 30, how many there are and where to go on', () => {
    expect(PAGE_SIZE).toBe(30);
    expect(pageOf(list, position)).toEqual({ rows: newestFirst(75, 46), total: 75, nextCursor: '0046' });
  });

  it('follows the cursor to the end without repeating or skipping', () => {
    const first = pageOf(list, position);
    const second = pageOf(list, position, { after: first.nextCursor! });
    const third = pageOf(list, position, { after: second.nextCursor! });

    expect([...first.rows, ...second.rows, ...third.rows]).toEqual(list);
    expect(second.total).toBe(75);
    expect(third).toEqual({ rows: newestFirst(15, 1), total: 75, nextCursor: null });
  });

  it('has no next page when exactly one page is left, or nothing', () => {
    expect(pageOf(newestFirst(30, 1), position).nextCursor).toBeNull();
    expect(pageOf([], position)).toEqual({ rows: [], total: 0, nextCursor: null });
  });

  it('goes on from the same place when something is added above or the row of the cursor is gone', () => {
    const { nextCursor } = pageOf(list, position);
    const after = { after: nextCursor! };

    expect(pageOf([80, 79, ...list], position, after).rows).toEqual(newestFirst(45, 16));
    expect(pageOf(list.filter((item) => item !== 46), position, after).rows).toEqual(newestFirst(45, 16));
  });

  it('gives from the top as many as were on screen, never less than a page', () => {
    expect(pageOf(list, position, { size: 60 })).toEqual({ rows: newestFirst(75, 16), total: 75, nextCursor: '0016' });
    expect(pageOf(list, position, { size: 200 }).rows).toEqual(list);
    for (const size of [0, -5, 3, Number.NaN]) expect(pageOf(list, position, { size }).rows).toHaveLength(30);
  });
});
