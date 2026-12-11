import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { oldEntry } from '@/test/old-entries';
import { createDb } from './db';
import {
  createFund,
  createMinistry,
  editEntry,
  getLedger,
  listFunds,
  recordExpense,
  recordIncome,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let general: { id: string };
let protemplo: { id: string };
let alabanzas: { id: string };
let infantil: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
  protemplo = await createFund(db, a.treasurerId, { name: 'Protemplo', restricted: true });
  alabanzas = await createMinistry(db, a.treasurerId, { name: 'Alabanzas' });
  infantil = await createMinistry(db, a.treasurerId, { name: 'Infantil' });
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const income = (amount: string) => ({
  date: '2026-12-06',
  concept: 'Ingreso de prueba',
  amount,
  fundId: general.id,
  incomeClass: 'OFFERING' as const,
  accountId: a.cashId,
});

const expense = (ministryId: string, amount: string) => ({
  date: '2026-12-08',
  concept: 'Gasto de prueba',
  amount,
  fundId: general.id,
  accountId: a.cashId,
  memberId: '',
  ministryId,
  lineItemId: '',
  relatedParty: false,
});

const EFECTIVO_BELOW = (amount: string) => `Este gasto deja «Efectivo» en \u2212$${amount}. Revise que la plata salió de esa cuenta.`;

/**
 * The only warning of an expense is that of its account, with the money of the
 * fund General (issue 173): the restricted funds no longer warn in the Libro.
 */
describe('editEntry hands back the same warnings as recordExpense', () => {
  it('warns when a higher amount leaves the account below zero, counting the entry once', async () => {
    await recordIncome(db, a.treasurerId, income('100.000'));
    const saved = await recordExpense(db, a.treasurerId, expense(infantil.id, '60.000'));
    expect(saved.warnings).toEqual([]);

    const edited = await editEntry(db, a.treasurerId, saved.id, expense(infantil.id, '130.000'));

    expect(edited.warnings).toEqual([{ code: 'ACCOUNT_NEGATIVE', message: EFECTIVO_BELOW('30.000') }]);
    expect((await getLedger(db, a.treasurerId)).overdrawnAccounts).toEqual([a.cashId]);
  });

  it('gives none when the edit fits: the old amount of the entry does not count twice', async () => {
    await recordIncome(db, a.treasurerId, income('100.000'));
    const saved = await recordExpense(db, a.treasurerId, expense(infantil.id, '90.000'));

    const edited = await editEntry(db, a.treasurerId, saved.id, expense(infantil.id, '100.000'));

    expect(edited.warnings).toEqual([]);
  });

  it('counts only the money of the fund General: an old income of Protemplo in the account does not cover it', async () => {
    await oldEntry(a, { type: 'INCOME', date: '2026-12-01', concept: 'Ofrenda vieja de Protemplo', amount: '500000.00', fundId: protemplo.id, accountId: a.cashId });
    const saved = await recordExpense(db, a.treasurerId, expense(infantil.id, '10.000'));

    const edited = await editEntry(db, a.treasurerId, saved.id, expense(infantil.id, '20.000'));

    expect(saved.warnings.map((warning) => warning.message)).toEqual([EFECTIVO_BELOW('10.000')]);
    expect(edited.warnings.map((warning) => warning.message)).toEqual([EFECTIVO_BELOW('20.000')]);
  });

  it('gives none when an old expense of a set-aside fund is corrected in its own fund', async () => {
    const old = await oldEntry(a, {
      type: 'EXPENSE', date: '2026-12-01', concept: 'Gasto viejo de Protemplo', amount: '40000.00', fundId: protemplo.id, accountId: a.cashId, ministryId: infantil.id,
    });

    const edited = await editEntry(db, a.treasurerId, old, { ...expense(infantil.id, '90.000'), fundId: protemplo.id });

    expect(edited.warnings).toEqual([]);
  });

  it('saves the edit and logs it in the same transaction, warned or not', async () => {
    await recordIncome(db, a.treasurerId, income('100.000'));
    const saved = await recordExpense(db, a.treasurerId, expense(infantil.id, '10.000'));

    const edited = await editEntry(db, a.treasurerId, saved.id, expense(alabanzas.id, '25.000'));

    expect(edited.warnings).toEqual([]);
    expect((await getLedger(db, a.treasurerId)).rows.find((row) => row.id === saved.id)).toMatchObject({ expense: 2_500_000n, ministryName: 'Alabanzas' });
    const log = (await auditLog(a.churchId)).filter((entry) => entry.entity === 'Entry');
    expect(log.map((entry) => entry.action)).toEqual(['entry.created', 'entry.created', 'entry.updated']);
  });

  it('an income has no warnings, and another church never counts', async () => {
    const generalB = (await listFunds(db, b.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
    const ministryB = await createMinistry(db, b.treasurerId, { name: 'Infantil' });
    await recordExpense(db, b.treasurerId, { ...expense(ministryB.id, '900.000'), fundId: generalB.id, accountId: b.cashId });
    const entry = await recordIncome(db, a.treasurerId, income('5.000'));
    const saved = await recordExpense(db, a.treasurerId, expense(infantil.id, '1.000'));

    const editedIncome = await editEntry(db, a.treasurerId, entry.id, { ...expense('', '6.000'), incomeClass: 'OFFERING', concept: 'Ingreso corregido' });
    const edited = await editEntry(db, a.treasurerId, saved.id, expense(infantil.id, '2.000'));

    expect(editedIncome.warnings).toEqual([]);
    expect(edited.warnings).toEqual([]);
  });
});
