import { describe, expect, it } from 'vitest';
import { historyTotals, memberHistory, memberHistoryLines, type HistorySource } from './member-history';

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
