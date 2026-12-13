import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createLineItem,
  createMinistry,
  deleteEntry,
  editEntry,
  getEntry,
  getReconciliations,
  listFunds,
  listMinistries,
  listMoneyAccounts,
  openOpeningBalances,
  openReconciliation,
  recordAccountTransfer,
  recordExpense,
  recordIncome,
  reverseEntry,
  saveDistribution,
  saveOpeningBalances,
  setMoneyAccountActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

const MONDAY = new Date('2026-12-06T20:00:00Z');
const NOW = new Date('2026-12-12T23:00:00Z');
const WHY = { reason: 'Se anotó dos veces.' };

let a: Church;
let generalId: string;
let ministryId: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  generalId = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  ministryId = (await listMinistries(db, a.treasurerId))[0]!.id;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const nequi = async () => (await listMoneyAccounts(db, a.treasurerId)).find((account) => account.id === a.nequiId)!;
const deactivate = () => setMoneyAccountActive(db, a.treasurerId, a.nequiId, false);
const reactivate = () => setMoneyAccountActive(db, a.treasurerId, a.nequiId, true);

const refused = async () => ({
  errors: [`La cuenta «${(await nequi()).name}» está desactivada. Reactívela para cambiar este movimiento.`],
});

const incomeInput = (accountId: string) => ({
  date: '2026-12-04',
  concept: 'Ofrenda del culto',
  amount: '40.000',
  fundId: generalId,
  incomeClass: 'OFFERING',
  accountId,
});

const expenseInput = (change: Partial<{ date: string; concept: string; amount: string; accountId: string }> = {}) => ({
  date: '2026-12-04',
  concept: 'Gasto inventado',
  amount: '40.000',
  fundId: generalId,
  accountId: a.nequiId,
  ministryId,
  lineItemId: '',
  relatedParty: false,
  ...change,
});

const income = (accountId: string) => recordIncome(db, a.treasurerId, incomeInput(accountId));
const expense = () => recordExpense(db, a.treasurerId, expenseInput());

const transfer = (fromAccountId: string, toAccountId: string) =>
  recordAccountTransfer(db, a.treasurerId, {
    date: '2026-12-04',
    concept: 'Traslado inventado',
    amount: '40.000',
    fundId: generalId,
    fromAccountId,
    toAccountId,
  });

async function state() {
  const read = (table: string) =>
    asApp({ churchId: a.churchId }, async (client) => (await client.query(`SELECT * FROM ${table} ORDER BY 1, 2`)).rows);
  return { entries: await read('entries'), meetings: await read('reconciliations'), log: await auditLog(a.churchId) };
}

async function reconcile() {
  const { id } = await openReconciliation(db, a.treasurerId, MONDAY);
  await closeReconciliation(db, a.treasurerId, { reconciliationId: id, attendeeIds: [a.treasurerId] });
}

describe('correcting a pending entry of a deactivated account', () => {
  let expenseId: string;

  beforeEach(async () => {
    await income(a.nequiId);
    expenseId = (await expense()).id;
    await deactivate();
  });

  it('is refused when it changes the amount or moves it to another account, and nothing changes', async () => {
    const before = await state();

    await expect(editEntry(db, a.treasurerId, expenseId, expenseInput({ amount: '30.000' }))).rejects.toMatchObject(await refused());
    await expect(editEntry(db, a.treasurerId, expenseId, expenseInput({ accountId: a.cashId }))).rejects.toMatchObject(
      await refused(),
    );

    expect(await state()).toEqual(before);
  });

  it('goes through when only the concept, the date, the ministry or the line item change: the account holds the same', async () => {
    const other = (await createMinistry(db, a.treasurerId, { name: 'Jóvenes' })).id;
    const lineItemId = (await createLineItem(db, a.treasurerId, { name: 'Sonido' })).id;
    const change = { concept: 'Gasto corregido', date: '2026-12-03', ministryId: other, lineItemId };

    await editEntry(db, a.treasurerId, expenseId, { ...expenseInput(), ...change });

    expect(await getEntry(db, a.treasurerId, expenseId)).toMatchObject(change);
    expect((await nequi()).balance).toBe(0n);
  });

  it('works as always once the account is reactivated', async () => {
    await reactivate();

    await editEntry(db, a.treasurerId, expenseId, expenseInput({ amount: '30.000' }));

    expect((await nequi()).balance).toBe(1_000_000n);
  });
});

describe('deleting a pending entry of a deactivated account', () => {
  it('is refused, and nothing changes', async () => {
    await income(a.nequiId);
    const { id } = await expense();
    await deactivate();
    const before = await state();

    await expect(deleteEntry(db, a.treasurerId, id)).rejects.toMatchObject(await refused());

    expect(await state()).toEqual(before);
  });

  it.each([
    ['into', () => [a.cashId, a.nequiId] as const],
    ['out of', () => [a.nequiId, a.cashId] as const],
  ])('is refused for a transfer %s it', async (_name, ends) => {
    const [from, to] = ends();
    const { id } = await transfer(from, to);
    await transfer(to, from);
    await deactivate();
    const before = await state();

    await expect(deleteEntry(db, a.treasurerId, id)).rejects.toMatchObject(await refused());

    expect(await state()).toEqual(before);
  });

  it('works as always once the account is reactivated', async () => {
    await income(a.nequiId);
    const { id } = await expense();
    await deactivate();
    await reactivate();

    await deleteEntry(db, a.treasurerId, id);

    expect((await nequi()).balance).toBe(4_000_000n);
  });
});

describe('reversing a reconciled entry of a deactivated account', () => {
  let incomeId: string;
  let transferId: string;

  beforeEach(async () => {
    incomeId = (await income(a.nequiId)).id;
    transferId = (await transfer(a.nequiId, a.cashId)).id;
    await reconcile();
    await deactivate();
  });

  it('is refused, and nothing changes', async () => {
    const before = await state();

    await expect(reverseEntry(db, a.treasurerId, incomeId, WHY, NOW)).rejects.toMatchObject(await refused());
    await expect(reverseEntry(db, a.treasurerId, transferId, WHY, NOW)).rejects.toMatchObject(await refused());

    expect(await state()).toEqual(before);
  });

  it('works as always once the account is reactivated', async () => {
    await reactivate();

    await reverseEntry(db, a.treasurerId, transferId, WHY, NOW);

    expect((await nequi()).balance).toBe(4_000_000n);
  });
});

describe('the opening balance of a deactivated account', () => {
  let reconciliationId: string;

  const save = (amount: string, date = '2026-12-01') =>
    saveOpeningBalances(db, a.treasurerId, {
      reconciliationId,
      date,
      balances: [{ fundId: generalId, accountId: a.nequiId, amount }],
    });

  beforeEach(async () => {
    reconciliationId = (await openOpeningBalances(db, a.treasurerId, MONDAY)).id;
    await save('40.000');
    await transfer(a.nequiId, a.cashId);
    await deactivate();
  });

  it('is not changed nor removed, and nothing is saved', async () => {
    const before = await state();

    await expect(save('30.000')).rejects.toMatchObject(await refused());
    await expect(save('')).rejects.toMatchObject(await refused());

    expect(await state()).toEqual(before);
  });

  it('takes a new date, which leaves the account as it was', async () => {
    await save('40.000', '2026-12-02');

    expect((await nequi()).balance).toBe(0n);
  });

  it('works as always once the account is reactivated', async () => {
    await reactivate();

    await save('30.000');

    expect((await nequi()).balance).toBe(-1_000_000n);
  });
});

describe('closing a distribution with a line in a deactivated account', () => {
  let reconciliationId: string;
  let lineItemId: string;

  const save = (accountId: string) =>
    saveDistribution(db, a.treasurerId, {
      reconciliationId,
      lines: [{ id: lineId, lineItemId, concept: 'Arriendo del templo', ministryId, parts: [{ accountId, amount: '40.000' }] }],
    });
  const close = () => closeReconciliation(db, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });
  const lineId = randomUUID();

  beforeEach(async () => {
    await income(a.cashId);
    reconciliationId = (await openReconciliation(db, a.treasurerId, MONDAY)).id;
    lineItemId = (await createLineItem(db, a.treasurerId, { name: 'Arriendo', ministryId })).id;
    await save(a.nequiId);
    await deactivate();
  });

  it('is refused, leaves the reconciliation open and saves nothing', async () => {
    const before = await state();

    await expect(close()).rejects.toMatchObject(await refused());

    expect(await state()).toEqual(before);
    expect((await getReconciliations(db, a.treasurerId, NOW)).open).toMatchObject({ id: reconciliationId });
    expect((await nequi()).balance).toBe(0n);
  });

  it('goes through once the line is moved to another account', async () => {
    await save(a.cashId);

    await close();

    expect((await nequi()).balance).toBe(0n);
    expect((await getReconciliations(db, a.treasurerId, NOW)).open).toBeNull();
  });

  it('goes through once the account is reactivated', async () => {
    await reactivate();

    await close();

    expect((await nequi()).balance).toBe(-4_000_000n);
  });
});

describe('an account that was already deactivated with money', () => {
  beforeEach(async () => {
    await income(a.nequiId);
    await asApp({ churchId: a.churchId }, (client) =>
      client.query('UPDATE money_accounts SET active = false WHERE id = $1', [a.nequiId]),
    );
  });

  it('is reactivated as it was', async () => {
    await reactivate();

    expect(await nequi()).toMatchObject({ active: true, balance: 4_000_000n });
  });
});
