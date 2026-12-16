import { describe, expect, it } from 'vitest';
import type { Reconciliation } from './reconciliation';
import { closedPage } from './reconciliation-page';
import { followingFortnight, proposedTitle } from './reconciliation';

const closed = (id: string, fortnight: string, closedAt = `${fortnight}T20:00:00Z`): Reconciliation => ({
  id,
  status: 'CLOSED',
  title: proposedTitle(fortnight),
  fortnight,
  meetingDate: closedAt.slice(0, 10),
  openedAt: new Date(closedAt),
  closedAt: new Date(closedAt),
});

const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id);

const fortnights = (count: number) => {
  const all: string[] = ['2025-01-15'];
  while (all.length < count) all.push(followingFortnight(all.at(-1)!));
  return all;
};
const many = (count: number) => fortnights(count).map((fortnight, index) => closed(`r${index + 1}`, fortnight));
const downFrom = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, index) => `r${from - index}`);

describe('closedPage: the closed reconciliations, 30 at a time (#260)', () => {
  it('gives the 30 closed last, without the open one', () => {
    const open: Reconciliation = { ...closed('open', '2027-01-15'), status: 'OPEN', closedAt: null };
    const page = closedPage([...many(38), open]);

    expect(ids(page.rows)).toEqual(downFrom(38, 9));
    expect(page.total).toBe(38);
    expect(page.nextCursor).not.toBeNull();
  });

  it('goes on without repeating or skipping when another one is closed in between', () => {
    const list = many(38);
    const { nextCursor } = closedPage(list);

    const second = closedPage([...list, closed('new', '2027-01-15')], { after: nextCursor! });

    expect(ids(second.rows)).toEqual(downFrom(8, 1));
    expect(second.nextCursor).toBeNull();
  });

  it('gives from the top as many as were on screen', () => {
    expect(closedPage(many(75), { size: 60 }).rows).toHaveLength(60);
  });

  it('orders by the moment of closing, not by the name of the fortnight', () => {
    const opening = closed('opening', '2026-11-30', '2026-12-01T10:00:00Z');
    const late = closed('late', '2026-11-30', '2026-12-06T10:00:00Z');
    const same = { ...closed('same', '2026-10-31', '2026-12-06T10:00:00Z'), openedAt: new Date('2026-12-06T09:00:00Z') };

    expect(ids(closedPage([opening, same, late]).rows)).toEqual(['late', 'same', 'opening']);
  });
});

describe('closedPage: by dates, every fortnight that touches the range, even in one day (#255)', () => {
  const list = [
    closed('oct2', '2026-10-31'),
    closed('nov1', '2026-11-15'),
    closed('nov2', '2026-11-30'),
    closed('dec1', '2026-12-15'),
  ];
  const within = (from?: string, to?: string) => ids(closedPage(list, { filters: { from, to } }).rows);

  it.each([
    ['2026-11-15', '2026-11-15', ['nov1']],
    ['2026-11-16', '2026-11-16', ['nov2']],
    ['2026-11-01', '2026-11-01', ['nov1']],
    ['2026-10-31', '2026-11-16', ['nov2', 'nov1', 'oct2']],
    ['2026-12-20', '2026-12-31', []],
  ])('from %s to %s', (from, to, expected) => {
    expect(within(from, to)).toEqual(expected);
  });

  it('takes only Desde or only Hasta', () => {
    expect(within('2026-11-30')).toEqual(['dec1', 'nov2']);
    expect(within(undefined, '2026-11-01')).toEqual(['nov1', 'oct2']);
  });

  it('counts what matches, not the whole history', () => {
    expect(closedPage(many(75), { filters: { from: '2025-01-01', to: '2025-12-31' } })).toMatchObject({ total: 24, nextCursor: null });
  });

  it('does not filter with Desde after Hasta', () => {
    expect(within('2026-12-01', '2026-11-01')).toHaveLength(4);
  });
});

describe('closedPage with titles written by the treasurer (issue 332)', () => {
  const list = [
    { ...closed('november', '2026-11-30'), title: 'Zeta' },
    { ...closed('december', '2026-12-15'), title: 'Alfa' },
    { ...closed('october', '2026-10-31'), title: 'Quincena del 31-dic-2030' },
  ];

  it('orders by the moment of closing, not by the title', () => {
    expect(ids(closedPage(list).rows)).toEqual(['december', 'november', 'october']);
  });

  it('filters by the dates of the fortnight, not by what the title says', () => {
    expect(ids(closedPage(list, { filters: { from: '2026-12-01', to: '2026-12-31' } }).rows)).toEqual(['december']);
  });
});
