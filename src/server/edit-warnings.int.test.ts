import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  createFund,
  createMinistry,
  listMinistries,
  editEntry,
  getLedger,
  listFunds,
  recordExpense,
  recordIncome,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let protemplo: { id: string };
let offerings: { id: string };
let titheOfTithes: { id: string };
let alabanzas: { id: string };
let infantil: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  const funds = await listFunds(db, a.treasurerId);
  offerings = funds.find((fund) => fund.kind === 'OFFERINGS')!;
  titheOfTithes = funds.find((fund) => fund.kind === 'TITHE_OF_TITHES')!;
  protemplo = await createFund(db, a.treasurerId, { name: 'Protemplo', restricted: true });
  // The ministry of praise comes with the church.
  alabanzas = (await listMinistries(db, a.treasurerId)).find((ministry) => ministry.name === 'Alabanzas')!;
  infantil = await createMinistry(db, a.treasurerId, { name: 'Infantil' });
});

/**
 * The warnings about funds and ministries. The expenses here go out of an
 * Efectivo with no money, so they also warn about the account: that warning
 * has its own tests (ledger-accounts.int.test.ts).
 */
const fundWarnings = ({ warnings }: { warnings: { code: string; message: string }[] }) =>
  warnings.filter((warning) => warning.code !== 'ACCOUNT_NEGATIVE');

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const income = (fundId: string, amount: string) => ({
  date: '2026-12-06',
  concept: 'Ingreso de prueba',
  amount,
  fundId,
  accountId: a.cashId,
});

const expense = (fundId: string, ministryId: string, amount: string) => ({
  date: '2026-12-08',
  concept: 'Gasto de prueba',
  amount,
  fundId,
  accountId: a.cashId,
  memberId: '',
  ministryId,
  lineItemId: '',
  relatedParty: false,
});

describe('editEntry hands back the same warnings as recordExpense', () => {
  it('warns when a higher amount leaves a restricted fund below zero, counting the entry once', async () => {
    await recordIncome(db, a.treasurerId, income(protemplo.id, '100.000'));
    const saved = await recordExpense(db, a.treasurerId, expense(protemplo.id, infantil.id, '60.000'));
    expect(fundWarnings(saved)).toEqual([]);

    const edited = await editEntry(db, a.treasurerId, saved.id, expense(protemplo.id, infantil.id, '130.000'));

    expect(fundWarnings(edited)).toEqual([
      { code: 'RESTRICTED_FUND_NEGATIVE', message: 'El fondo restringido «Protemplo» queda en negativo: \u2212$30.000.' },
    ]);
    expect((await getLedger(db, a.treasurerId)).overdrawn).toEqual([protemplo.id]);
  });

  it('gives none when the edit fits: the old amount of the entry does not count twice', async () => {
    await recordIncome(db, a.treasurerId, income(protemplo.id, '100.000'));
    const saved = await recordExpense(db, a.treasurerId, expense(protemplo.id, infantil.id, '90.000'));

    const edited = await editEntry(db, a.treasurerId, saved.id, expense(protemplo.id, infantil.id, '100.000'));

    expect(fundWarnings(edited)).toEqual([]);
  });

  it('warns when the fund changes to a restricted one that cannot hold it', async () => {
    const saved = await recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id, '20.000'));

    const edited = await editEntry(db, a.treasurerId, saved.id, expense(protemplo.id, infantil.id, '20.000'));

    expect(fundWarnings(edited).map((warning) => warning.code)).toEqual(['RESTRICTED_FUND_NEGATIVE']);
  });

  it('warns when the ministry changes to Alabanzas or the fund to the Diezmo de diezmos', async () => {
    const saved = await recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id, '10.000'));

    const praise = await editEntry(db, a.treasurerId, saved.id, expense(offerings.id, alabanzas.id, '10.000'));
    const other = await editEntry(db, a.treasurerId, saved.id, expense(titheOfTithes.id, infantil.id, '10.000'));
    const right = await editEntry(db, a.treasurerId, saved.id, expense(titheOfTithes.id, alabanzas.id, '10.000'));

    expect(fundWarnings(praise).map((warning) => warning.code)).toEqual(['PRAISE_NOT_FROM_TITHE_OF_TITHES']);
    expect(fundWarnings(other).map((warning) => warning.code)).toEqual(['TITHE_OF_TITHES_NOT_FOR_PRAISE']);
    expect(fundWarnings(right)).toEqual([]);
  });

  it('saves the edit and logs it in the same transaction, warned or not', async () => {
    const saved = await recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id, '10.000'));

    const edited = await editEntry(db, a.treasurerId, saved.id, expense(offerings.id, alabanzas.id, '25.000'));

    expect(fundWarnings(edited)).toHaveLength(1);
    expect((await getLedger(db, a.treasurerId)).rows[0]).toMatchObject({ expense: 2_500_000n, ministryName: 'Alabanzas' });
    const log = (await auditLog(a.churchId)).filter((entry) => entry.entity === 'Entry');
    expect(log.map((entry) => entry.action)).toEqual(['entry.created', 'entry.updated']);
  });

  it('an income has no warnings, and another church never counts', async () => {
    const protemploB = await createFund(db, b.treasurerId, { name: 'Protemplo', restricted: true });
    const ministryB = await createMinistry(db, b.treasurerId, { name: 'Infantil' });
    await recordExpense(db, b.treasurerId, { ...expense(protemploB.id, ministryB.id, '900.000'), accountId: b.cashId });
    const entry = await recordIncome(db, a.treasurerId, income(offerings.id, '5.000'));
    const saved = await recordExpense(db, a.treasurerId, expense(protemplo.id, infantil.id, '1.000'));

    const editedIncome = await editEntry(db, a.treasurerId, entry.id, { ...expense(offerings.id, '', '6.000'), concept: 'Ingreso corregido' });
    const edited = await editEntry(db, a.treasurerId, saved.id, expense(protemplo.id, infantil.id, '2.000'));

    expect(fundWarnings(editedIncome)).toEqual([]);
    expect(fundWarnings(edited)[0]?.message).toBe('El fondo restringido «Protemplo» queda en negativo: \u2212$2.000.');
  });
});
