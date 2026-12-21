import { describe, expect, it } from 'vitest';
import { PAGE_SIZE, pageFrom, pageOf, pageSize, placeSaved, savedBelow } from './pagination';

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

describe('pageFrom: a page the database already cut', () => {
  const rows = (count: number) => Array.from({ length: count }, (_, index) => `${100 - index}`);
  const same = (row: string) => row;

  it('keeps one page and points to the last row it shows when there are more', () => {
    const page = pageFrom(rows(PAGE_SIZE + 1), 90, same);

    expect(page.rows).toEqual(rows(PAGE_SIZE));
    expect(page.total).toBe(90);
    expect(page.nextCursor).toBe(rows(PAGE_SIZE).at(-1));
  });

  it('has no cursor when nothing is left', () => {
    expect(pageFrom(rows(3), 33, same)).toEqual({ rows: rows(3), total: 33, nextCursor: null });
    expect(pageFrom([], 0, same)).toEqual({ rows: [], total: 0, nextCursor: null });
  });

  it('keeps as many as asked, and never less than a page', () => {
    expect(pageFrom(rows(61), 61, same, 60).rows).toHaveLength(60);
    expect(pageFrom(rows(31), 31, same, 2).rows).toHaveLength(PAGE_SIZE);
    expect(pageSize()).toBe(PAGE_SIZE);
    expect(pageSize(75.9)).toBe(75);
    expect(pageSize(Number.NaN)).toBe(PAGE_SIZE);
  });
});

describe('pageOf with another order', () => {
  const oldestFirst = [...list].reverse();
  const isAfter = (item: number, cursor: string) => item > Number(cursor);

  it('goes on after the cursor by the order it is given', () => {
    const first = pageOf(oldestFirst, position, {}, isAfter);
    const second = pageOf(oldestFirst, position, { after: first.nextCursor! }, isAfter);

    expect(first.rows).toEqual(oldestFirst.slice(0, 30));
    expect(second).toEqual({ rows: oldestFirst.slice(30, 60), total: 75, nextCursor: '0060' });
  });
});

const item = (id: number) => ({ id: String(id) });
const items = newestFirst(75, 1).map(item);
const firstPage = () => pageOf(items, (row) => row.id.padStart(4, '0'));

describe('savedBelow', () => {
  it('gives the row just saved and where it goes, only when the page does not reach it', () => {
    expect(savedBelow(items, '10', firstPage())).toEqual({ row: item(10), position: 65 });
    expect(savedBelow(items, '46', firstPage())).toBeUndefined();
    expect(savedBelow(items, '45', firstPage())).toEqual({ row: item(45), position: 30 });
  });

  it('gives nothing without a saved row, or when it is not in the list', () => {
    expect(savedBelow(items, undefined, firstPage())).toBeUndefined();
    expect(savedBelow(items, 'otro', firstPage())).toBeUndefined();
  });
});

describe('placeSaved', () => {
  const { rows } = firstPage();

  it('leaves the rows as they are without a saved row', () => {
    expect(placeSaved(rows)).toEqual({ listed: rows, shown: 30 });
  });

  it('keeps it apart, saying how many are missing between, when there is a gap', () => {
    expect(placeSaved(rows, { row: item(10), position: 65 })).toEqual({ listed: rows, further: { row: item(10), skipped: 35 }, shown: 31, apartId: '10' });
  });

  it('puts it right under the rows when nothing is missing between', () => {
    expect(placeSaved(rows, { row: item(45), position: 30 })).toEqual({ listed: [...rows, item(45)], shown: 31, apartId: '45' });
  });

  it('does not repeat it once the rows reach it', () => {
    expect(placeSaved(rows, { row: item(46), position: 29 })).toEqual({ listed: rows, shown: 30 });
  });
});
