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

    const history = (await getMemberHistory(db, a.treasurerId, ana.id))!;

    expect(history.member).toMatchObject({ id: ana.id, name: 'Ana Prueba', titheCount: 1, total: 7_000_000n });
    expect(history.lines).toEqual([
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

    const history = (await getMemberHistory(db, a.treasurerId, ana.id))!;

    expect(history.lines.map(({ id, reversal }) => [id, reversal])).toEqual([
      [undone.id, { reconciliationId: null }],
      [kept.id, null],
    ]);
    expect(history.totals.total).toBe(5_000_000n);
    expect(history.member).toMatchObject({ titheCount: 1, total: 5_000_000n });
  });

  it('serves a member with nothing, and a deactivated one', async () => {
    const empty = await createMember(db, a.treasurerId, { name: 'Caleb Prueba', type: 'PERSON' });
    await setMemberActive(db, a.treasurerId, empty.id, false);

    expect(await getMemberHistory(db, a.treasurerId, empty.id)).toMatchObject({
      member: { id: empty.id, active: false },
      lines: [],
      totals: { tithes: 0n, offerings: 0n, total: 0n },
    });
  });

  it('lets the pastor read it, and only read', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    await give(ana.id);

    expect((await getMemberHistory(db, a.pastorId, ana.id))?.totals.total).toBe(5_000_000n);
    await expect(createMember(db, a.pastorId, { name: 'Otro', type: 'PERSON' })).rejects.toBeInstanceOf(NotAllowedError);
  });

  it('does not find a member of another church, nor one that does not exist', async () => {
    const theirs = await createMember(db, b.treasurerId, { name: 'Caleb Prueba', type: 'PERSON' });

    expect(await getMemberHistory(db, a.treasurerId, theirs.id)).toBeNull();
    expect(await getMemberHistory(db, a.pastorId, theirs.id)).toBeNull();
    expect(await getMemberHistory(db, a.treasurerId, randomUUID())).toBeNull();
    expect(await getMemberHistory(db, a.treasurerId, 'no-es-un-id')).toBeNull();
  });

  it('does not mix the money of other members', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    const caleb = await createMember(db, a.treasurerId, { name: 'Caleb Prueba', type: 'PERSON' });
    await give(caleb.id, { amount: '99.000' });

    expect((await getMemberHistory(db, a.treasurerId, ana.id))?.lines).toEqual([]);
  });
});
