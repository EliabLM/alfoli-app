import { describe, expect, it } from 'vitest';
import { historyTotals, memberHistory, memberHistoryLines, memberHistoryPage, type HistorySource } from './member-history';

const entry = (overrides: Partial<HistorySource> & { id: string }): HistorySource => ({
  type: 'INCOME',
  incomeClass: 'TITHE',
  memberId: 'ana',
  date: '2026-11-15',
  concept: 'Diezmo',
  amount: 15_000_000n,
  accountId: 'efectivo',
  reconciliationId: null,
  reversesId: null,
  recordedAt: new Date('2026-11-15T15:00:00Z'),
  ...overrides,
});

const reversal = (id: string, reversesId: string, overrides: Partial<HistorySource> = {}): HistorySource =>
  entry({ id, type: 'REVERSAL', reversesId, concept: 'Anulación: Diezmo', date: '2026-12-20', ...overrides });

describe('memberHistory: las líneas', () => {
  it('makes one line for each tithe and each offering of the member, with its date, kind, amount and account', () => {
    const { lines } = memberHistory('ana', [
      entry({ id: 't1', date: '2026-11-15' }),
      entry({ id: 'o1', incomeClass: 'OFFERING', concept: 'Ofrenda', date: '2026-11-22', amount: 5_000_000n, accountId: 'nequi' }),
    ]);

    expect(lines.map(({ id, date, kind, amount, accountId }) => ({ id, date, kind, amount, accountId }))).toEqual([
      { id: 'o1', date: '2026-11-22', kind: 'OFFERING', amount: 5_000_000n, accountId: 'nequi' },
      { id: 't1', date: '2026-11-15', kind: 'TITHE', amount: 15_000_000n, accountId: 'efectivo' },
    ]);
  });

  it('puts the most recent first, and breaks a tie by the moment it was recorded', () => {
    const { lines } = memberHistory('ana', [
      entry({ id: 'a', date: '2026-11-15', recordedAt: new Date('2026-11-15T10:00:00Z') }),
      entry({ id: 'b', date: '2026-12-06' }),
      entry({ id: 'c', date: '2026-11-15', recordedAt: new Date('2026-11-15T18:00:00Z') }),
    ]);

    expect(lines.map(({ id }) => id)).toEqual(['b', 'c', 'a']);
  });

  it('keeps only what belongs to the member and is a tithe or an offering', () => {
    const { lines } = memberHistory('ana', [
      entry({ id: 'mine' }),
      entry({ id: 'other', memberId: 'caleb' }),
      entry({ id: 'anonymous', memberId: null }),
      entry({ id: 'no-class', incomeClass: null }),
      entry({ id: 'expense', type: 'EXPENSE' }),
    ]);

    expect(lines.map(({ id }) => id)).toEqual(['mine']);
  });

  it('says whether the reconciliation took each line, or nothing while it is pending', () => {
    const { lines } = memberHistory('ana', [
      entry({ id: 'taken', reconciliationId: 'q-nov' }),
      entry({ id: 'pending', date: '2026-12-06' }),
    ]);

    expect(lines.map(({ id, reconciliationId }) => [id, reconciliationId])).toEqual([
      ['pending', null],
      ['taken', 'q-nov'],
    ]);
  });

  it('shows the concept only when it is not the one the app writes', () => {
    const { lines } = memberHistory('ana', [
      entry({ id: 'plain', date: '2026-11-01', concept: 'Diezmo' }),
      entry({ id: 'plain-offering', date: '2026-11-02', incomeClass: 'OFFERING', concept: 'Ofrenda' }),
      entry({ id: 'written', date: '2026-11-03', concept: 'Diezmo de octubre' }),
      entry({ id: 'loose', date: '2026-11-04', incomeClass: 'OFFERING', concept: 'Ofrenda suelta' }),
    ]);

    expect(lines.map(({ id, concept }) => [id, concept])).toEqual([
      ['loose', 'Ofrenda suelta'],
      ['written', 'Diezmo de octubre'],
      ['plain-offering', null],
      ['plain', null],
    ]);
  });
});

describe('memberHistory: lo anulado', () => {
  it('shows a reversed entry once, marked, and does not make a line of the reversal', () => {
    const { lines } = memberHistory('ana', [entry({ id: 't1' }), reversal('r1', 't1', { reconciliationId: 'q-dic' })]);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ id: 't1', reversal: { reconciliationId: 'q-dic' } });
  });

  it('marks it as pending to reconcile while its reversal is not taken by a reconciliation', () => {
    const { lines } = memberHistory('ana', [entry({ id: 't1' }), reversal('r1', 't1')]);

    expect(lines[0].reversal).toEqual({ reconciliationId: null });
  });

  it('leaves a line that was not reversed without mark', () => {
    const { lines } = memberHistory('ana', [entry({ id: 't1' })]);

    expect(lines[0].reversal).toBeNull();
  });

  it('finds the reversal of an offering too', () => {
    const { lines } = memberHistory('ana', [
      entry({ id: 'o1', incomeClass: 'OFFERING', concept: 'Ofrenda' }),
      reversal('r1', 'o1', { incomeClass: 'OFFERING', reconciliationId: 'q-dic' }),
    ]);

    expect(lines[0]).toMatchObject({ id: 'o1', kind: 'OFFERING', reversal: { reconciliationId: 'q-dic' } });
  });
});

describe('memberHistory: los totales', () => {
  it('adds the tithes, the offerings and both, without what was reversed', () => {
    const { totals } = memberHistory('ana', [
      entry({ id: 't1', amount: 15_000_000n }),
      entry({ id: 't2', amount: 20_000_000n, date: '2026-12-06' }),
      reversal('r2', 't2'),
      entry({ id: 'o1', incomeClass: 'OFFERING', concept: 'Ofrenda', amount: 5_050_000n }),
      entry({ id: 'o2', incomeClass: 'OFFERING', concept: 'Ofrenda', amount: 1_000_000n, reconciliationId: 'q-nov' }),
      reversal('r3', 'o2', { incomeClass: 'OFFERING', reconciliationId: 'q-dic' }),
    ]);

    expect(totals).toEqual({ tithes: 15_000_000n, offerings: 5_050_000n, total: 20_050_000n });
  });

  it('is zero for a member with nothing', () => {
    expect(memberHistory('ana', [])).toEqual({ lines: [], totals: { tithes: 0n, offerings: 0n, total: 0n } });
  });

  it('can be added over any list of lines, so a filter can narrow them first', () => {
    const lines = memberHistoryLines('ana', [
      entry({ id: 't1', date: '2026-11-15', amount: 15_000_000n }),
      entry({ id: 't2', date: '2026-12-06', amount: 20_000_000n }),
    ]);

    expect(historyTotals(lines.filter(({ date }) => date.startsWith('2026-12')))).toEqual({
      tithes: 20_000_000n,
      offerings: 0n,
      total: 20_000_000n,
    });
  });
});

describe('memberHistoryPage: el filtro', () => {
  const many = (count: number, over: Partial<HistorySource> = {}) =>
    Array.from({ length: count }, (_, index) =>
      entry({
        id: `t${String(index).padStart(3, '0')}`,
        date: '2026-11-15',
        recordedAt: new Date(Date.UTC(2026, 10, 15, 12, 0, index)),
        ...over,
      }),
    );

  const ask = (request: Partial<Parameters<typeof memberHistoryPage>[2]> = {}) => ({ currentYear: 2026, ...request });

  it('shows the current year by default, with its totals', () => {
    const result = memberHistoryPage(
      'ana',
      [
        entry({ id: 'now', date: '2026-03-01', amount: 10_000_000n }),
        entry({ id: 'before', date: '2025-12-31', amount: 99_000_000n }),
      ],
      ask(),
    );

    expect(result.page.rows.map(({ id }) => id)).toEqual(['now']);
    expect(result.totals).toEqual({ tithes: 10_000_000n, offerings: 0n, total: 10_000_000n });
    expect(result.period).toEqual({ year: 2026 });
    expect(result.years).toEqual([2026, 2025]);
  });

  it('filters by the month inside the year, by the date of the movement', () => {
    const entries = [
      entry({ id: 'oct', date: '2026-10-31' }),
      entry({ id: 'nov-1', date: '2026-11-01' }),
      entry({ id: 'nov-2', date: '2026-11-30', reconciliationId: 'q-dic' }),
      entry({ id: 'dic', date: '2026-12-01' }),
    ];

    const result = memberHistoryPage('ana', entries, ask({ filters: { year: 2026, month: 11 } }));

    expect(result.page.rows.map(({ id }) => id)).toEqual(['nov-2', 'nov-1']);
    expect(result.query).toBe('anio=2026&mes=11');
  });

  it('shows everything for «todos»', () => {
    const result = memberHistoryPage(
      'ana',
      [entry({ id: 'a', date: '2024-01-01' }), entry({ id: 'b', date: '2026-05-01' })],
      ask({ filters: { year: 'ALL', month: 5 } }),
    );

    expect(result.page.rows.map(({ id }) => id)).toEqual(['b', 'a']);
    expect(result.period).toEqual({ year: 'ALL' });
    expect(result.query).toBe('anio=todos');
  });

  it('puts a reversed line in the period of the movement, not in the one of the reversal', () => {
    const entries = [
      entry({ id: 't1', date: '2026-10-20', amount: 15_000_000n }),
      reversal('r1', 't1', { date: '2026-12-20' }),
    ];

    const october = memberHistoryPage('ana', entries, ask({ filters: { year: 2026, month: 10 } }));
    const december = memberHistoryPage('ana', entries, ask({ filters: { year: 2026, month: 12 } }));

    expect(october.page.rows).toEqual([expect.objectContaining({ id: 't1', reversal: { reconciliationId: null } })]);
    expect(october.totals.total).toBe(0n);
    expect(december.page.rows).toEqual([]);
  });

  it('ignores a year or a month that does not serve, and says what it used', () => {
    const result = memberHistoryPage('ana', [entry({ id: 'a', date: '2026-02-01' })], ask({ filters: { year: 2019, month: 2 } }));

    expect(result.page.rows.map(({ id }) => id)).toEqual(['a']);
    expect(result.period).toEqual({ year: 2026, month: 2 });
    expect(result.query).toBe('mes=2');
  });

  it('tells apart a filter with nothing from a member with nothing', () => {
    const filtered = memberHistoryPage('ana', [entry({ id: 'a', date: '2026-02-01' })], ask({ filters: { year: 2026, month: 7 } }));
    const nothing = memberHistoryPage('ana', [], ask());

    expect(filtered).toMatchObject({ page: { rows: [], total: 0 }, recorded: 1 });
    expect(filtered.totals).toEqual({ tithes: 0n, offerings: 0n, total: 0n });
    expect(nothing).toMatchObject({ page: { rows: [], total: 0 }, recorded: 0, years: [2026] });
  });
});

describe('memberHistoryPage: las páginas', () => {
  const lines = Array.from({ length: 65 }, (_, index) =>
    entry({
      id: `t${String(index).padStart(3, '0')}`,
      date: '2026-11-15',
      amount: 1_000_000n,
      recordedAt: new Date(Date.UTC(2026, 10, 15, 12, 0, index)),
    }),
  );
  const ask = (request: Partial<Parameters<typeof memberHistoryPage>[2]> = {}) => ({ currentYear: 2026, ...request });

  it('shows 30 lines and counts and adds all of the filtered ones', () => {
    const { page, totals } = memberHistoryPage('ana', lines, ask());

    expect(page.rows).toHaveLength(30);
    expect(page.total).toBe(65);
    expect(page.nextCursor).not.toBeNull();
    expect(totals.total).toBe(65_000_000n);
  });

  it('continues after the cursor with the next 30 and then the rest, without repeating', () => {
    const first = memberHistoryPage('ana', lines, ask()).page;
    const second = memberHistoryPage('ana', lines, ask({ after: first.nextCursor! })).page;
    const third = memberHistoryPage('ana', lines, ask({ after: second.nextCursor! })).page;

    const ids = [...first.rows, ...second.rows, ...third.rows].map(({ id }) => id);
    expect(second.rows).toHaveLength(30);
    expect(third.rows).toHaveLength(5);
    expect(third.nextCursor).toBeNull();
    expect(new Set(ids).size).toBe(65);
    expect(ids).toEqual(lines.map(({ id }) => id).reverse());
  });

  it('starts the next page at the same place when a line is added above or the cursor line is gone', () => {
    const first = memberHistoryPage('ana', lines, ask()).page;
    const added = entry({ id: 'zzz', date: '2026-12-01', recordedAt: new Date('2026-12-01T10:00:00Z') });
    const withoutCursor = lines.filter(({ id }) => id !== first.rows.at(-1)!.id);

    const afterAdd = memberHistoryPage('ana', [...lines, added], ask({ after: first.nextCursor! })).page;
    const afterDelete = memberHistoryPage('ana', withoutCursor, ask({ after: first.nextCursor! })).page;

    expect(afterAdd.rows.map(({ id }) => id)).toEqual(memberHistoryPage('ana', lines, ask({ after: first.nextCursor! })).page.rows.map(({ id }) => id));
    expect(afterDelete.rows[0].id).toBe(memberHistoryPage('ana', lines, ask({ after: first.nextCursor! })).page.rows[0].id);
  });

  it('asks for as many lines as it had when a size is given', () => {
    const { page } = memberHistoryPage('ana', lines, ask({ size: 45 }));

    expect(page.rows).toHaveLength(45);
  });
});
