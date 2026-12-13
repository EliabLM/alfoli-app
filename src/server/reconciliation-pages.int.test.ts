import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { followingFortnight } from '@/domain/reconciliation';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  getReconciliations,
  listClosedReconciliations,
  listFunds,
  noteRealMoney,
  openReconciliation,
  recordIncome,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const nextDay = (date: string) => new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);

const meet = async (fortnight: string, church: Church = a, before: (id: string) => Promise<unknown> = async () => {}) => {
  const { id } = await openReconciliation(db, church.treasurerId, new Date(`${nextDay(fortnight)}T20:00:00Z`));
  await before(id);
  await closeReconciliation(db, church.treasurerId, { reconciliationId: id, attendeeIds: [church.pastorId] });
  return id;
};

const meetings = async (count: number, church: Church = a) => {
  const ids: string[] = [];
  for (let fortnight = '2025-01-15'; ids.length < count; fortnight = followingFortnight(fortnight)) ids.push(await meet(fortnight, church));
  return ids;
};

const idsOf = (rows: readonly { id: string }[]) => rows.map((row) => row.id);

describe('listClosedReconciliations: 30 at a time, the last one closed first (#260)', () => {
  it('gives the pages without the open one, and does not repeat when another one is closed in between', async () => {
    const newestFirst = (await meetings(32)).reverse();

    const first = await listClosedReconciliations(db, a.treasurerId);
    expect(idsOf(first.rows)).toEqual(newestFirst.slice(0, 30));
    expect(first.total).toBe(32);

    await meet('2026-05-15');
    await openReconciliation(db, a.treasurerId, new Date('2026-06-01T20:00:00Z'));
    const second = await listClosedReconciliations(db, a.treasurerId, { after: first.nextCursor! });

    expect(idsOf(second.rows)).toEqual(newestFirst.slice(30));
    expect(second).toMatchObject({ total: 33, nextCursor: null });
    expect(second.revision).toBeGreaterThan(first.revision);
  });

  it('filters the whole history by the fortnight of each one, even when the range touches it one day', async () => {
    const [january, secondHalf, february] = await meetings(3);

    const page = await listClosedReconciliations(db, a.treasurerId, { filters: { from: '2025-01-31', to: '2025-02-01' } });

    expect(idsOf(page.rows)).toEqual([february, secondHalf]);
    expect(page).toMatchObject({ total: 2, filters: { from: '2025-01-31', to: '2025-02-01' } });
    expect(idsOf((await listClosedReconciliations(db, a.treasurerId, { filters: { to: '2025-01-01' } })).rows)).toEqual([january]);
  });

  it('gives each one with its entries and differences, the same ones the meeting shows', async () => {
    const general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
    await recordIncome(db, a.treasurerId, {
      date: '2025-01-15', concept: 'Ofrenda inventada', amount: '100.000', fundId: general.id, incomeClass: 'OFFERING', accountId: a.cashId,
    });
    await meet('2025-01-15', a, (reconciliationId) =>
      noteRealMoney(db, a.treasurerId, { reconciliationId, accountId: a.cashId, amount: '80.000', note: '' }),
    );
    await meet('2025-01-31');

    const { rows } = await listClosedReconciliations(db, a.treasurerId);

    expect(rows).toEqual((await getReconciliations(db, a.treasurerId)).closed);
    expect(rows[1]).toMatchObject({ entryCount: 1, fortnight: '2025-01-15', meetingDate: '2025-01-16' });
    expect(rows[1].differences.find((line) => line.accountId === a.cashId)!.difference).toBe(-2_000_000n);
  });

  it('is the same for the pastor, and shows nothing of another church', async () => {
    const [own] = await meetings(1);
    const [other] = await meetings(1, b);

    expect(idsOf((await listClosedReconciliations(db, a.pastorId)).rows)).toEqual([own]);
    expect(idsOf((await listClosedReconciliations(db, b.pastorId)).rows)).toEqual([other]);
  });
});
