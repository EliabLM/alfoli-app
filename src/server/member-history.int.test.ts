import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createMember,
  getMemberHistory,
  listFunds,
  NotAllowedError,
  openReconciliation,
  recordIncome,
  reverseEntry,
  setMemberActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

let a: Church;
let b: Church;
let general: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
});

const NOW = new Date('2026-12-20T20:00:00Z');

const give = (memberId: string, over: { incomeClass?: 'TITHE' | 'OFFERING'; date?: string; amount?: string; concept?: string; accountId?: string } = {}) =>
  recordIncome(db, a.treasurerId, {
    date: over.date ?? '2026-12-01',
    concept: over.concept ?? '',
    amount: over.amount ?? '50.000',
    fundId: general,
    incomeClass: over.incomeClass ?? 'TITHE',
    accountId: over.accountId ?? a.cashId,
    memberId,
  });

async function closeFortnight(day: string) {
  const { id } = await openReconciliation(db, a.treasurerId, new Date(`${day}T20:00:00Z`));
  await closeReconciliation(db, a.treasurerId, { reconciliationId: id, attendeeIds: [a.treasurerId] });
  return id;
}

describe('getMemberHistory', () => {
  it('serves the tithes and the offerings of the member, the latest first, with its totals, accounts and fortnights', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    const tithe = await give(ana.id, { date: '2026-12-01' });
    const fortnight = await closeFortnight('2026-12-06');
    const offering = await give(ana.id, { incomeClass: 'OFFERING', date: '2026-12-10', amount: '20.000', accountId: a.nequiId, concept: 'Para el techo' });

    const history = (await getMemberHistory(db, a.treasurerId, ana.id, { now: NOW }))!;

    expect(history.member).toMatchObject({ id: ana.id, name: 'Ana Prueba', titheCount: 1, total: 7_000_000n });
    expect(history.page.rows).toEqual([
      expect.objectContaining({ id: offering.id, kind: 'OFFERING', amount: 2_000_000n, accountId: a.nequiId, reconciliationId: null, concept: 'Para el techo', reversal: null }),
      expect.objectContaining({ id: tithe.id, kind: 'TITHE', amount: 5_000_000n, accountId: a.cashId, reconciliationId: fortnight, concept: null, reversal: null }),
    ]);
    expect(history.totals).toEqual({ tithes: 5_000_000n, offerings: 2_000_000n, total: 7_000_000n });
    expect(history.accounts[a.cashId]).toBe('Efectivo');
    expect(history.accounts[a.nequiId]).toBeDefined();
    expect(history.fortnights[fortnight]).toBe('2026-11-30');
  });

  it('shows what was reversed once, marked, and does not add it', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    const kept = await give(ana.id, { date: '2026-12-01' });
    const undone = await give(ana.id, { date: '2026-12-02', amount: '30.000' });
    await closeFortnight('2026-12-06');
    await reverseEntry(db, a.treasurerId, undone.id, { reason: 'Se registró dos veces.' }, NOW);

    const history = (await getMemberHistory(db, a.treasurerId, ana.id, { now: NOW }))!;

    expect(history.page.rows.map(({ id, reversal }) => [id, reversal])).toEqual([
      [undone.id, { reconciliationId: null }],
      [kept.id, null],
    ]);
    expect(history.totals.total).toBe(5_000_000n);
    expect(history.member).toMatchObject({ titheCount: 1, total: 5_000_000n });
  });

  it('serves a member with nothing, and a deactivated one', async () => {
    const empty = await createMember(db, a.treasurerId, { name: 'Caleb Prueba', type: 'PERSON' });
    await setMemberActive(db, a.treasurerId, empty.id, false);

    expect(await getMemberHistory(db, a.treasurerId, empty.id, { now: NOW })).toMatchObject({
      member: { id: empty.id, active: false },
      page: { rows: [], total: 0 },
      totals: { tithes: 0n, offerings: 0n, total: 0n },
    });
  });

  it('lets the pastor read it, and only read', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    await give(ana.id);

    expect((await getMemberHistory(db, a.pastorId, ana.id, { now: NOW }))?.totals.total).toBe(5_000_000n);
    await expect(createMember(db, a.pastorId, { name: 'Otro', type: 'PERSON' })).rejects.toBeInstanceOf(NotAllowedError);
  });

  it('does not find a member of another church, nor one that does not exist', async () => {
    const theirs = await createMember(db, b.treasurerId, { name: 'Caleb Prueba', type: 'PERSON' });

    expect(await getMemberHistory(db, a.treasurerId, theirs.id, { now: NOW })).toBeNull();
    expect(await getMemberHistory(db, a.pastorId, theirs.id, { now: NOW })).toBeNull();
    expect(await getMemberHistory(db, a.treasurerId, randomUUID(), { now: NOW })).toBeNull();
    expect(await getMemberHistory(db, a.treasurerId, 'no-es-un-id', { now: NOW })).toBeNull();
  });

  it('does not mix the money of other members', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    const caleb = await createMember(db, a.treasurerId, { name: 'Caleb Prueba', type: 'PERSON' });
    await give(caleb.id, { amount: '99.000' });

    expect((await getMemberHistory(db, a.treasurerId, ana.id, { now: NOW }))?.page.rows).toEqual([]);
  });

  it('filters by the year and the month of the date of the movement, and adds all of what it filters', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    await give(ana.id, { date: '2025-11-10', amount: '10.000' });
    await give(ana.id, { date: '2026-10-31', amount: '20.000' });
    const november = await give(ana.id, { date: '2026-11-15', amount: '30.000' });
    const offering = await give(ana.id, { date: '2026-11-30', amount: '5.000', incomeClass: 'OFFERING' });
    await give(ana.id, { date: '2026-12-01', amount: '40.000' });

    const history = (await getMemberHistory(db, a.treasurerId, ana.id, { now: NOW, filters: { year: 2026, month: 11 } }))!;

    expect(history.page.rows.map(({ id }) => id)).toEqual([offering.id, november.id]);
    expect(history.totals).toEqual({ tithes: 3_000_000n, offerings: 500_000n, total: 3_500_000n });
    expect(history.period).toEqual({ year: 2026, month: 11 });
    expect(history.years).toEqual([2026, 2025]);
    expect(history.recorded).toBe(5);
    expect(history.query).toBe('anio=2026&mes=11');
  });

  it('uses the current year by default and every year for «todos»', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    await give(ana.id, { date: '2025-11-10' });
    await give(ana.id, { date: '2026-11-15' });

    const byDefault = (await getMemberHistory(db, a.treasurerId, ana.id, { now: NOW }))!;
    const everything = (await getMemberHistory(db, a.treasurerId, ana.id, { now: NOW, filters: { year: 'ALL' } }))!;

    expect(byDefault.page.total).toBe(1);
    expect(everything.page.total).toBe(2);
    expect(everything.totals.total).toBe(10_000_000n);
  });

  it('puts a reversed movement in the period of its date, not in the one of the reversal', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    const undone = await give(ana.id, { date: '2026-10-20', amount: '30.000' });
    await closeFortnight('2026-12-06');
    await reverseEntry(db, a.treasurerId, undone.id, { reason: 'Se registró dos veces.' }, NOW);

    const october = (await getMemberHistory(db, a.treasurerId, ana.id, { now: NOW, filters: { year: 2026, month: 10 } }))!;
    const december = (await getMemberHistory(db, a.treasurerId, ana.id, { now: NOW, filters: { year: 2026, month: 12 } }))!;

    expect(october.page.rows).toEqual([expect.objectContaining({ id: undone.id, reversal: { reconciliationId: null } })]);
    expect(october.totals.total).toBe(0n);
    expect(december.page.rows).toEqual([]);
  });

  it('pages by 30, counts the total of the filter and follows the cursor with the revision of the audit log', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    for (let day = 1; day <= 35; day += 1) await give(ana.id, { date: `2026-11-${String(day % 28 + 1).padStart(2, '0')}`, amount: '1.000' });

    const first = (await getMemberHistory(db, a.treasurerId, ana.id, { now: NOW }))!;
    const second = (await getMemberHistory(db, a.treasurerId, ana.id, { now: NOW, after: first.page.nextCursor! }))!;
    await give(ana.id, { date: '2026-11-02' });
    const later = (await getMemberHistory(db, a.treasurerId, ana.id, { now: NOW }))!;

    expect(first.page).toMatchObject({ total: 35 });
    expect(first.page.rows).toHaveLength(30);
    expect(first.totals.total).toBe(3_500_000n);
    expect(second.page.rows).toHaveLength(5);
    expect(second.page.nextCursor).toBeNull();
    expect(second.revision).toBe(first.revision);
    expect(later.revision).toBeGreaterThan(first.revision);
  });

  it('keeps the accounts and the fortnights of every line, not only of the ones of the page', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    const old = await give(ana.id, { date: '2026-11-01', accountId: a.nequiId });
    const fortnight = await closeFortnight('2026-11-06');
    await give(ana.id, { date: '2026-12-01' });

    const history = (await getMemberHistory(db, a.treasurerId, ana.id, { now: NOW, filters: { year: 2026, month: 12 } }))!;

    expect(history.page.rows.map(({ id }) => id)).not.toContain(old.id);
    expect(history.accounts[a.nequiId]).toBeDefined();
    expect(history.fortnights[fortnight]).toBeDefined();
  });

  it('lets the pastor read it filtered', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    await give(ana.id, { date: '2026-11-15' });

    const history = await getMemberHistory(db, a.pastorId, ana.id, { now: NOW, filters: { year: 2026, month: 11 } });

    expect(history?.totals.total).toBe(5_000_000n);
  });
});
