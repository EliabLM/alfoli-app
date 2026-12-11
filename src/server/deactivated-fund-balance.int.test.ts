import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { oldEntry } from '@/test/old-entries';
import { createDb } from './db';
import {
  closeReconciliation,
  createFund,
  deleteEntry,
  editEntry,
  getEntry,
  getFundLedger,
  listFunds,
  listMinistries,
  openReconciliation,
  reverseEntry,
  setFundActive,
} from './treasury';

/**
 * No change leaves money in a deactivated fund (issue 225): the old entries of
 * the book that moved it are not corrected, reversed nor deleted if its
 * balance would change.
 */
const db = createDb(process.env.DATABASE_URL_APP!);

const NOW = new Date('2026-12-12T23:00:00Z');
const WHY = { reason: 'Se anotó dos veces.' };

let a: Church;
let generalId: string;
let fundId: string;
let ministryId: string;
let incomeId: string;
let expenseId: string;

/** A fund that received 40.000 and spent them through the book, before issue 173: it holds nothing. */
beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  generalId = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  ministryId = (await listMinistries(db, a.treasurerId))[0]!.id;
  fundId = (await createFund(db, a.treasurerId, { name: 'Misiones' })).id;
  const common = { date: '2026-12-04', amount: '40000.00', fundId, accountId: a.cashId };
  incomeId = await oldEntry(a, { ...common, type: 'INCOME', concept: 'Ofrenda para misiones' });
  expenseId = await oldEntry(a, { ...common, type: 'EXPENSE', concept: 'Pasajes', ministryId });
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const deactivate = () => setFundActive(db, a.treasurerId, fundId, false);
const reactivate = () => setFundActive(db, a.treasurerId, fundId, true);

const refused = { errors: ['El fondo «Misiones» está desactivado. Reactívelo para cambiar este movimiento.'] };

const expense = (change: Partial<{ date: string; concept: string; amount: string; fundId: string }> = {}) => ({
  date: '2026-12-04',
  concept: 'Pasajes',
  amount: '40.000',
  fundId,
  accountId: a.cashId,
  ministryId,
  lineItemId: '',
  relatedParty: false,
  ...change,
});

const balance = async () => (await getFundLedger(db, a.treasurerId, fundId))!.balance;

/** Everything the book and the log hold, to see that a refusal changed nothing. */
async function state() {
  const entries = await asApp({ churchId: a.churchId }, async (client) => (await client.query('SELECT * FROM entries ORDER BY id')).rows);
  return { entries, log: await auditLog(a.churchId) };
}

async function reconcile() {
  const { id } = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
  await closeReconciliation(db, a.treasurerId, { reconciliationId: id, attendeeIds: [a.treasurerId] });
}

describe('correcting a pending entry of a deactivated fund', () => {
  beforeEach(deactivate);

  it('is refused when it changes the amount or moves it to another fund, and nothing changes', async () => {
    const before = await state();

    await expect(editEntry(db, a.treasurerId, expenseId, expense({ amount: '30.000' }))).rejects.toMatchObject(refused);
    await expect(editEntry(db, a.treasurerId, expenseId, expense({ fundId: generalId }))).rejects.toMatchObject(refused);

    expect(await state()).toEqual(before);
  });

  it('goes through when only the concept or the date change: the fund holds the same', async () => {
    await editEntry(db, a.treasurerId, expenseId, expense({ concept: 'Pasajes de la visita', date: '2026-12-03' }));

    expect(await getEntry(db, a.treasurerId, expenseId)).toMatchObject({ concept: 'Pasajes de la visita', date: '2026-12-03' });
    expect(await balance()).toBe(0n);
  });

  it('works as always once the fund is reactivated', async () => {
    await reactivate();

    await editEntry(db, a.treasurerId, expenseId, expense({ amount: '30.000' }));

    expect(await balance()).toBe(1_000_000n);
  });
});

describe('reversing a reconciled entry of a deactivated fund', () => {
  beforeEach(async () => {
    await reconcile();
    await deactivate();
  });

  it('is refused, and nothing changes', async () => {
    const before = await state();

    await expect(reverseEntry(db, a.treasurerId, expenseId, WHY, NOW)).rejects.toMatchObject(refused);
    await expect(reverseEntry(db, a.treasurerId, incomeId, WHY, NOW)).rejects.toMatchObject(refused);

    expect(await state()).toEqual(before);
  });

  it('works as always once the fund is reactivated', async () => {
    await reactivate();

    await reverseEntry(db, a.treasurerId, expenseId, WHY, NOW);

    expect(await balance()).toBe(4_000_000n);
  });
});

describe('deleting a pending entry of a deactivated fund', () => {
  it('is refused, and nothing changes', async () => {
    await deactivate();
    const before = await state();

    await expect(deleteEntry(db, a.treasurerId, expenseId)).rejects.toMatchObject(refused);

    expect(await state()).toEqual(before);
  });

  it('is refused for the pending reversal that left it with nothing', async () => {
    await reconcile();
    const reversals = [await reverseEntry(db, a.treasurerId, expenseId, WHY, NOW), await reverseEntry(db, a.treasurerId, incomeId, WHY, NOW)];
    await deactivate();

    await expect(deleteEntry(db, a.treasurerId, reversals[0]!.id)).rejects.toMatchObject(refused);
    expect(await balance()).toBe(0n);
  });

  it('works as always once the fund is reactivated', async () => {
    await deactivate();
    await reactivate();

    await deleteEntry(db, a.treasurerId, expenseId);

    expect(await balance()).toBe(4_000_000n);
  });
});

describe('a deactivation in progress', () => {
  it.each([
    ['a correction', () => editEntry(db, a.treasurerId, expenseId, expense({ amount: '30.000' }))],
    ['a deletion', () => deleteEntry(db, a.treasurerId, expenseId)],
  ])('is waited for by %s, so the fund never ends deactivated with money', async (_name, change) => {
    let attempt: Promise<unknown> | undefined;

    // Another session is deactivating the fund and has not committed yet.
    await asApp({ churchId: a.churchId }, async (client) => {
      await client.query('SELECT id FROM funds WHERE id = $1 FOR UPDATE', [fundId]);
      await client.query('UPDATE funds SET active = false WHERE id = $1', [fundId]);
      attempt = change().then(
        () => 'changed',
        (error: { errors: string[] }) => error,
      );
      await new Promise((resolve) => setTimeout(resolve, 500));
    });

    expect(await attempt).toMatchObject(refused);
  });
});
