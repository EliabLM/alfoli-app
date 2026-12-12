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

  it('has no next page when exactly one page is left, or nothing', () => {
    expect(pageOf(newestFirst(30, 1), position).nextCursor).toBeNull();
    expect(pageOf([], position)).toEqual({ rows: [], total: 0, nextCursor: null });
  });
});
