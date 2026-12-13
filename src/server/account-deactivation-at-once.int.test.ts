import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { meanwhile } from '@/test/concurrent';
import { createDb, type Db } from './db';
import {
  closeReconciliation,
  createLineItem,
  createMember,
  deleteEntry,
  editEntry,
  listFunds,
  listMinistries,
  listMoneyAccounts,
  openOpeningBalances,
  openReconciliation,
  recordAccountTransfer,
  recordCountTransfer,
  recordExpense,
  recordIncome,
  reverseEntry,
  saveDistribution,
  saveOpeningBalances,
  setMoneyAccountActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const MONDAY = new Date('2026-12-06T20:00:00Z');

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

const income = (on: Db, accountId: string, submissionId?: string) =>
  recordIncome(on, a.treasurerId, {
    submissionId,
    date: '2026-12-04',
    concept: 'Ofrenda del culto',
    amount: '40.000',
    fundId: generalId,
    incomeClass: 'OFFERING',
    accountId,
  });

const expenseInput = (accountId: string) => ({
  date: '2026-12-04',
  concept: 'Gasto inventado',
  amount: '40.000',
  fundId: generalId,
  accountId,
  ministryId,
  lineItemId: '',
  relatedParty: false,
});

const expense = (on: Db, accountId: string) => recordExpense(on, a.treasurerId, expenseInput(accountId));

const transfer = (on: Db, fromAccountId: string, toAccountId: string) =>
  recordAccountTransfer(on, a.treasurerId, {
    date: '2026-12-04',
    concept: 'Traslado inventado',
    amount: '40.000',
    fundId: generalId,
    fromAccountId,
    toAccountId,
  });

const meeting = async () => (await openReconciliation(db, a.treasurerId, MONDAY)).id;

const close = (on: Db, reconciliationId: string) =>
  closeReconciliation(on, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });

const deactivate = (on: Db = db) => setMoneyAccountActive(on, a.treasurerId, a.nequiId, false);
const reactivate = () => setMoneyAccountActive(db, a.treasurerId, a.nequiId, true);

const nequi = async () => (await listMoneyAccounts(db, a.treasurerId)).find((account) => account.id === a.nequiId)!;

type Operation = { at: string; prepare: () => Promise<(on: Db) => Promise<unknown>> };

async function countTransfer() {
  const reconciliationId = await meeting();
  const memberId = (await createMember(db, a.treasurerId, { name: 'Familia Ríos Prueba', type: 'FAMILY' })).id;
  return (on: Db) =>
    recordCountTransfer(on, a.treasurerId, {
      reconciliationId,
      kind: 'TITHE',
      memberId,
      concept: '',
      amount: '40.000',
      accountId: a.nequiId,
    });
}

async function openingBalance() {
  const reconciliationId = (await openOpeningBalances(db, a.treasurerId, MONDAY)).id;
  return (on: Db) =>
    saveOpeningBalances(on, a.treasurerId, {
      reconciliationId,
      date: '2026-12-01',
      balances: [{ fundId: generalId, accountId: a.nequiId, amount: '40.000' }],
    });
}

const choosingTheAccount: [string, Operation][] = [
  ['an income', { at: 'entry.create', prepare: async () => (on) => income(on, a.nequiId) }],
  ['an expense', { at: 'entry.create', prepare: async () => (on) => expense(on, a.nequiId) }],
  ['a transfer into it', { at: 'entry.create', prepare: async () => (on) => transfer(on, a.cashId, a.nequiId) }],
  ['a transfer out of it', { at: 'entry.create', prepare: async () => (on) => transfer(on, a.nequiId, a.cashId) }],
  ['a transfer of the count', { at: 'entry.create', prepare: countTransfer }],
  ['an opening balance', { at: 'entry.create', prepare: openingBalance }],
  [
    'an entry moved into it',
    {
      at: 'entry.update',
      prepare: async () => {
        const { id } = await income(db, a.cashId);
        return (on) =>
          editEntry(on, a.treasurerId, id, {
            date: '2026-12-04',
            concept: 'Ofrenda del culto',
            amount: '40.000',
            fundId: generalId,
            incomeClass: 'OFFERING',
            accountId: a.nequiId,
            ministryId: '',
            lineItemId: '',
            relatedParty: false,
          });
      },
    },
  ],
];

const changingItsBalance: [string, Operation][] = [
  [
    'a correction of the amount',
    {
      at: 'entry.update',
      prepare: async () => {
        await income(db, a.nequiId);
        const { id } = await expense(db, a.nequiId);
        return (on) => editEntry(on, a.treasurerId, id, { ...expenseInput(a.nequiId), amount: '30.000' });
      },
    },
  ],
  [
    'a correction of an opening balance',
    {
      at: 'entry.update',
      prepare: async () => {
        const reconciliationId = (await openOpeningBalances(db, a.treasurerId, MONDAY)).id;
        const save = (on: Db, amount: string) =>
          saveOpeningBalances(on, a.treasurerId, {
            reconciliationId,
            date: '2026-12-01',
            balances: [{ fundId: generalId, accountId: a.nequiId, amount }],
          });
        await save(db, '40.000');
        await transfer(db, a.nequiId, a.cashId);
        return (on) => save(on, '30.000');
      },
    },
  ],
  [
    'a deletion',
    {
      at: 'entry.delete',
      prepare: async () => {
        await income(db, a.nequiId);
        const { id } = await expense(db, a.nequiId);
        return (on) => deleteEntry(on, a.treasurerId, id);
      },
    },
  ],
  [
    'a reversal',
    {
      at: 'entry.create',
      prepare: async () => {
        await income(db, a.nequiId);
        const { id } = await expense(db, a.nequiId);
        await close(db, await meeting());
        return (on) => reverseEntry(on, a.treasurerId, id, { reason: 'Se anotó dos veces.' });
      },
    },
  ],
  [
    'the closing of a distribution that spends from it',
    {
      at: 'entry.create',
      prepare: async () => {
        const reconciliationId = await meeting();
        const lineItem = await createLineItem(db, a.treasurerId, { name: 'Arriendo', ministryId });
        await saveDistribution(db, a.treasurerId, {
          reconciliationId,
          lines: [
            {
              id: randomUUID(),
              lineItemId: lineItem.id,
              concept: 'Arriendo del templo',
              ministryId,
              parts: [{ accountId: a.nequiId, amount: '40.000' }],
            },
          ],
        });
        return (on) => close(on, reconciliationId);
      },
    },
  ],
];

describe('money on its way to an account that is being deactivated', () => {
  it.each([...choosingTheAccount, ...changingItsBalance])(
    'is saved and the deactivation refused when %s got there first',
    async (_name, { at, prepare }) => {
      const run = await prepare();

      const result = await meanwhile(db, at, run, deactivate);

      expect(result.first).toMatchObject({ ok: true });
      expect(result.second).toMatchObject({ ok: false, errors: [expect.stringContaining('No se puede desactivar')] });
      expect(result.secondWaited).toBe(true);
      expect(await nequi()).toMatchObject({ active: true });
      expect((await nequi()).balance).not.toBe(0n);
    },
  );

  it.each(choosingTheAccount)('is refused and nothing saved when the deactivation beats %s', async (_name, { prepare }) => {
    const run = await prepare();

    const result = await meanwhile(db, 'auditLog.create', deactivate, () => run(db));

    expect(result.first).toMatchObject({ ok: true });
    expect(result.second).toMatchObject({ ok: false });
    expect(await nequi()).toMatchObject({ active: false, balance: 0n });
  });

  it.each(changingItsBalance)('is refused and nothing saved when the deactivation beats %s', async (_name, { prepare }) => {
    const run = await prepare();

    const result = await meanwhile(db, 'auditLog.create', deactivate, () => run(db));

    expect(result.first).toMatchObject({ ok: true });
    expect(result.second).toMatchObject({ ok: false, errors: [expect.stringContaining('está desactivada. Reactívela')] });
    expect(result.secondWaited).toBe(true);
    expect(await nequi()).toMatchObject({ active: false, balance: 0n });
  });

  it('says why, and leaves the submission free to be sent again', async () => {
    const submissionId = randomUUID();

    const result = await meanwhile(db, 'auditLog.create', deactivate, () => income(db, a.nequiId, submissionId));

    expect(result.second).toEqual({ ok: false, errors: [expect.stringContaining('está desactivada: reactívela o elija otra.')] });
    await reactivate();
    await income(db, a.nequiId, submissionId);
    expect((await nequi()).balance).toBe(4_000_000n);
  });
});

describe('movements of the General fund', () => {
  it.each([
    ['another income in the same account', () => income(db, a.cashId)],
    ['an expense from the same account', () => expense(db, a.cashId)],
    ['a transfer between the same accounts', () => transfer(db, a.nequiId, a.cashId)],
  ])('do not wait for each other: %s', async (_name, other) => {
    const result = await meanwhile(db, 'entry.create', (on) => transfer(on, a.cashId, a.nequiId), other);

    expect(result).toMatchObject({ first: { ok: true }, second: { ok: true }, secondWaited: false });
  });
});
