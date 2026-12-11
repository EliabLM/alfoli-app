import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { oldEntry } from '@/test/old-entries';
import { createDb } from './db';
import {
  createFund,
  createMinistry,
  getLedger,
  listFunds,
  recordExpense,
  recordIncome,
} from './treasury';

// The warnings of the Libro are those of its accounts, with the money of the
// fund General (issue 173). A restricted fund no longer warns here: its money
// leaves by an outflow, with its own warning in the book of the fund.

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let protemplo: { id: string };
let general: { id: string };
let alabanzas: { id: string };
let infantil: { id: string };

const generalOf = async (church: Church) => (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  protemplo = await createFund(db, a.treasurerId, { name: 'Protemplo', restricted: true });
  general = await generalOf(a);
  alabanzas = await createMinistry(db, a.treasurerId, { name: 'Alabanzas' });
  infantil = await createMinistry(db, a.treasurerId, { name: 'Infantil' });
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const income = (church: Church, fundId: string, amount: string) => ({
  date: '2026-12-06',
  concept: 'Ingreso de prueba',
  amount,
  fundId,
  incomeClass: 'OFFERING' as const,
  accountId: church.cashId,
});

const expense = (church: Church, fundId: string, ministryId: string, amount: string) => ({
  date: '2026-12-08',
  concept: 'Gasto de prueba',
  amount,
  fundId,
  accountId: church.cashId,
  ministryId,
  lineItemId: '',
  relatedParty: false,
});

const efectivoBelow = (amount: string) => `Este gasto deja «Efectivo» en −$${amount}. Revise que la plata salió de esa cuenta.`;

describe('the warnings of recordExpense never block', () => {
  it('saves an expense that leaves its account below zero and hands back the warning', async () => {
    await recordIncome(db, a.treasurerId, income(a, general.id, '100.000'));

    const saved = await recordExpense(db, a.treasurerId, expense(a, general.id, infantil.id, '130.000'));

    expect(saved.warnings).toEqual([{ code: 'ACCOUNT_NEGATIVE', message: efectivoBelow('30.000') }]);
    const book = await getLedger(db, a.treasurerId);
    expect(book.rows.map((row) => row.expense)).toEqual([null, 13_000_000n]);
    expect(book.overdrawnAccounts).toEqual([a.cashId]);
  });

  it('gives no warning and no red account when the expense fits, Alabanzas included', async () => {
    await recordIncome(db, a.treasurerId, income(a, general.id, '100.000'));

    const saved = await recordExpense(db, a.treasurerId, expense(a, general.id, alabanzas.id, '40.000'));

    expect(saved.warnings).toEqual([]);
    expect((await getLedger(db, a.treasurerId)).overdrawnAccounts).toEqual([]);
  });

  it('does not count the money of a restricted fund in the account, nor warn about the fund (issue 173)', async () => {
    await oldEntry(a, { type: 'INCOME', date: '2026-12-01', concept: 'Protemplo de antes', amount: '500000.00', fundId: protemplo.id, accountId: a.cashId });

    const saved = await recordExpense(db, a.treasurerId, expense(a, general.id, infantil.id, '10.000'));

    expect(saved.warnings).toEqual([{ code: 'ACCOUNT_NEGATIVE', message: efectivoBelow('10.000') }]);
    expect((await getLedger(db, a.treasurerId)).overdrawnAccounts).toEqual([a.cashId]);
  });

  it('logs the expense in the audit log in the same transaction, warned or not', async () => {
    const saved = await recordExpense(db, a.treasurerId, expense(a, general.id, infantil.id, '10.000'));

    const log = (await auditLog(a.churchId)).filter((entry) => entry.entity === 'Entry');
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ action: 'entry.created', entityId: saved.id });
  });
});

describe('the pastors read the red accounts', () => {
  it('shows a pastor the accounts below zero', async () => {
    await recordExpense(db, a.treasurerId, expense(a, general.id, infantil.id, '10.000'));

    expect((await getLedger(db, a.pastorId)).overdrawnAccounts).toEqual([a.cashId]);
  });
});

describe('with two churches', () => {
  it('the balances and the warnings of one church never count the entries of the other', async () => {
    const generalB = await generalOf(b);
    const ministryB = await createMinistry(db, b.treasurerId, { name: 'Infantil' });
    await recordIncome(db, b.treasurerId, income(b, generalB.id, '500.000'));
    await recordExpense(db, b.treasurerId, expense(b, generalB.id, ministryB.id, '600.000'));

    expect((await getLedger(db, b.treasurerId)).overdrawnAccounts).toEqual([b.cashId]);
    expect((await getLedger(db, a.treasurerId)).overdrawnAccounts).toEqual([]);

    // The 500.000 of B are not in the Efectivo of A.
    await recordIncome(db, a.treasurerId, income(a, general.id, '5.000'));
    const saved = await recordExpense(db, a.treasurerId, expense(a, general.id, infantil.id, '6.000'));
    expect(saved.warnings[0]?.message).toBe(efectivoBelow('1.000'));
  });

  it('a fund of another church is not found, so no warning leaks about it', async () => {
    const generalB = await generalOf(b);

    await expect(recordExpense(db, a.treasurerId, expense(a, generalB.id, infantil.id, '1.000'))).rejects.toMatchObject({
      errors: ['El fondo no existe.'],
    });
  });
});
