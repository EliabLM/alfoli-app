import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  getReconciliations,
  listFunds,
  openReconciliation,
  recordIncome,
  reverseEntry,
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

const fundId = async (kind: string, church = a) => (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === kind)!.id;
const income = async (incomeClass: 'TITHE' | 'OFFERING', amount: string, church = a) =>
  recordIncome(db, church.treasurerId, {
    date: '2026-12-04',
    concept: '',
    amount,
    fundId: await fundId('GENERAL', church),
    incomeClass,
    accountId: church.cashId,
    anonymous: incomeClass === 'TITHE',
  });
const tithe = (amount: string, church = a) => income('TITHE', amount, church);
const meet = (church = a) => openReconciliation(db, church.treasurerId, new Date('2026-12-06T20:00:00Z'));
const close = (reconciliationId: string) => closeReconciliation(db, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });
const summary = async (userId = a.treasurerId) => (await getReconciliations(db, userId)).open!.summary;

describe('the summary of the open reconciliation', () => {
  it('follows each entry, carries what the last closing left and takes away a reversal; the pastor reads the same', async () => {
    const reversed = await tithe('300.000');
    const first = await meet();
    await close(first.id);

    await meet();
    expect(await summary()).toEqual({
      tithes: 0n,
      offerings: 0n,
      fortnight: 0n,
      previous: { balance: 27_000_000n, closed: { title: 'Quincena del 30-nov-2026', opening: false } },
      total: 27_000_000n,
    });

    await tithe('500.000');
    await income('OFFERING', '40.000');
    expect(await summary()).toMatchObject({ tithes: 50_000_000n, offerings: 4_000_000n, fortnight: 54_000_000n, total: 81_000_000n });

    await reverseEntry(db, a.treasurerId, reversed.id, { reason: 'Se anotó de más' });
    expect(await summary()).toMatchObject({ tithes: 20_000_000n, total: 51_000_000n });
    expect(await summary(a.pastorId)).toEqual(await summary());
  });

  it('adds up nothing of another church', async () => {
    await tithe('900.000');
    await meet(b);

    expect(await summary(b.treasurerId)).toEqual({
      tithes: 0n,
      offerings: 0n,
      fortnight: 0n,
      previous: { balance: 0n, closed: null },
      total: 0n,
    });
  });
});
