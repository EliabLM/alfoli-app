import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  createFund,
  createMinistry,
  listMinistries,
  renameMinistry,
  getLedger,
  listFunds,
  recordExpense,
  recordIncome,
  setFundRestricted,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let protemplo: { id: string };
let offerings: { id: string };
let titheOfTithes: { id: string };
let alabanzas: { id: string };
let infantil: { id: string };

const kindOf = async (church: Church, kind: string) => (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === kind)!;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  protemplo = await createFund(db, a.treasurerId, { name: 'Protemplo', restricted: true });
  offerings = await kindOf(a, 'OFFERINGS');
  titheOfTithes = await kindOf(a, 'TITHE_OF_TITHES');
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
  ministryId,
  lineItemId: '',
  relatedParty: false,
});

describe('the warnings of recordExpense never block', () => {
  it('saves an expense that leaves a restricted fund below zero and hands back the warning', async () => {
    await recordIncome(db, a.treasurerId, income(protemplo.id, '100.000'));

    const saved = await recordExpense(db, a.treasurerId, expense(protemplo.id, infantil.id, '130.000'));

    expect(fundWarnings(saved)).toEqual([
      { code: 'RESTRICTED_FUND_NEGATIVE', message: 'El fondo restringido «Protemplo» queda en negativo: \u2212$30.000.' },
    ]);
    const book = await getLedger(db, a.treasurerId);
    expect(book.rows.map((row) => row.expense)).toEqual([null, 13_000_000n]);
    expect(book.overdrawn).toEqual([protemplo.id]);
  });

  it('gives no warning and no red fund when the expense fits', async () => {
    await recordIncome(db, a.treasurerId, income(protemplo.id, '100.000'));

    const saved = await recordExpense(db, a.treasurerId, expense(protemplo.id, infantil.id, '40.000'));

    expect(fundWarnings(saved)).toEqual([]);
    expect((await getLedger(db, a.treasurerId)).overdrawn).toEqual([]);
  });

  it('keeps warning the same after the ministry of praise is renamed, and ignores a new one called Alabanzas', async () => {
    await renameMinistry(db, a.treasurerId, alabanzas.id, 'Música');
    const impostor = await createMinistry(db, a.treasurerId, { name: 'Alabanzas' });

    const praise = await recordExpense(db, a.treasurerId, expense(offerings.id, alabanzas.id, '10.000'));
    const right = await recordExpense(db, a.treasurerId, expense(titheOfTithes.id, alabanzas.id, '10.000'));
    const other = await recordExpense(db, a.treasurerId, expense(titheOfTithes.id, impostor.id, '10.000'));
    const plain = await recordExpense(db, a.treasurerId, expense(offerings.id, impostor.id, '10.000'));

    expect(fundWarnings(praise).map((warning) => warning.code)).toEqual(['PRAISE_NOT_FROM_TITHE_OF_TITHES']);
    expect(fundWarnings(right)).toEqual([]);
    expect(fundWarnings(other).map((warning) => warning.code)).toEqual(['TITHE_OF_TITHES_NOT_FOR_PRAISE']);
    expect(fundWarnings(plain)).toEqual([]);
  });

  it('warns about Alabanzas paid from another fund and about the Diezmo de diezmos paying another ministry', async () => {
    const praise = await recordExpense(db, a.treasurerId, expense(offerings.id, alabanzas.id, '10.000'));
    const other = await recordExpense(db, a.treasurerId, expense(titheOfTithes.id, infantil.id, '10.000'));
    const right = await recordExpense(db, a.treasurerId, expense(titheOfTithes.id, alabanzas.id, '10.000'));

    expect(fundWarnings(praise).map((warning) => warning.code)).toEqual(['PRAISE_NOT_FROM_TITHE_OF_TITHES']);
    expect(fundWarnings(other).map((warning) => warning.code)).toEqual(['TITHE_OF_TITHES_NOT_FOR_PRAISE']);
    expect(fundWarnings(right)).toEqual([]);
    expect((await getLedger(db, a.treasurerId)).rows).toHaveLength(3);
  });

  it('reads the restriction as it is when the expense is recorded', async () => {
    await setFundRestricted(db, a.treasurerId, protemplo.id, false);

    const saved = await recordExpense(db, a.treasurerId, expense(protemplo.id, infantil.id, '10.000'));

    expect(fundWarnings(saved)).toEqual([]);
  });

  it('logs the expense in the audit log in the same transaction, warned or not', async () => {
    const saved = await recordExpense(db, a.treasurerId, expense(protemplo.id, infantil.id, '10.000'));

    const log = (await auditLog(a.churchId)).filter((entry) => entry.entity === 'Entry');
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ action: 'entry.created', entityId: saved.id });
  });
});

describe('the pastors read the red funds', () => {
  it('shows a pastor the restricted funds below zero', async () => {
    await recordExpense(db, a.treasurerId, expense(protemplo.id, infantil.id, '10.000'));

    expect((await getLedger(db, a.pastorId)).overdrawn).toEqual([protemplo.id]);
  });
});

describe('with two churches', () => {
  it('the balances and the warnings of one church never count the entries of the other', async () => {
    const protemploB = await createFund(db, b.treasurerId, { name: 'Protemplo', restricted: true });
    const ministryB = await createMinistry(db, b.treasurerId, { name: 'Infantil' });
    await recordIncome(db, b.treasurerId, { ...income(protemploB.id, '500.000'), accountId: b.cashId });
    await recordExpense(db, b.treasurerId, { ...expense(protemploB.id, ministryB.id, '600.000'), accountId: b.cashId });

    expect((await getLedger(db, b.treasurerId)).overdrawn).toEqual([protemploB.id]);
    expect((await getLedger(db, a.treasurerId)).overdrawn).toEqual([]);

    // A's fund of the same name is empty: only A's own expense counts.
    const saved = await recordExpense(db, a.treasurerId, expense(protemplo.id, infantil.id, '1.000'));
    expect(fundWarnings(saved)[0]?.message).toBe('El fondo restringido «Protemplo» queda en negativo: \u2212$1.000.');
  });

  it('a fund of another church is not found, so no warning leaks about it', async () => {
    const protemploB = await createFund(db, b.treasurerId, { name: 'Protemplo B', restricted: true });

    await expect(recordExpense(db, a.treasurerId, expense(protemploB.id, infantil.id, '1.000'))).rejects.toMatchObject({
      errors: ['El fondo no existe.'],
    });
  });
});
