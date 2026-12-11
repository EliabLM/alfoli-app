import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { oldEntry } from '@/test/old-entries';
import { createDb } from './db';
import {
  closeReconciliation,
  createMember,
  createMinistry,
  getAccountCatalog,
  getEntryRow,
  getFundLedger,
  getLedger,
  getMinutes,
  getReconciliations,
  listFunds,
  noteRealMoney,
  openReconciliation,
  recordAccountTransfer,
  recordExpense,
  recordIncome,
  recordOutflow,
  reverseEntry,
} from './treasury';

// The Libro and the reconciliation with the fund General only (issue 173 of
// spec 168, ADR 0004): the money of the set-aside funds is kept apart and goes
// out with outflows, in no account. What the book says by account, the real
// money and the differences count the fund General only.

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let general: { id: string };
let titheOfTithes: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  const funds = await listFunds(db, a.treasurerId);
  general = funds.find((fund) => fund.kind === 'GENERAL')!;
  titheOfTithes = funds.find((fund) => fund.kind === 'TITHE_OF_TITHES')!;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

/** A meeting of 6-dic with one tithe of $1.000.000 in Efectivo: closing it moves $100.000 to the Diezmo de diezmos. */
async function closeMeeting() {
  const member = await createMember(db, a.treasurerId, { name: 'Rincón Ortega', type: 'FAMILY' });
  await recordIncome(db, a.treasurerId, {
    date: '2026-12-04',
    concept: '',
    amount: '1.000.000',
    fundId: general.id,
    incomeClass: 'TITHE',
    accountId: a.cashId,
    memberId: member.id,
  });
  const meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
  await closeReconciliation(db, a.treasurerId, { reconciliationId: meeting.id, attendeeIds: [a.treasurerId] });
  return meeting.id;
}

const cashLine = <T extends { accountId: string } | { id: string }>(lines: T[]) =>
  lines.find((line) => ('accountId' in line ? line.accountId : line.id) === a.cashId);

describe('the reconciliation compares the real money with the fund General only', () => {
  it('shows no difference when an outflow of a set-aside fund took money out of the count', async () => {
    await closeMeeting();
    // After the meeting the treasurer pays the drummer from the Diezmo de diezmos: the pastors hand it over apart.
    await recordOutflow(db, a.treasurerId, titheOfTithes.id, { date: '2026-12-07', concept: 'Baterista', amount: '60.000' });
    const next = await openReconciliation(db, a.treasurerId, new Date('2026-12-20T20:00:00Z'));
    // In Efectivo there is the money of the General: $1.000.000 less the $100.000 of the distribution.
    await noteRealMoney(db, a.treasurerId, { reconciliationId: next.id, accountId: a.cashId, amount: '900.000', note: '' });

    const { open } = await getReconciliations(db, a.treasurerId, new Date('2026-12-20T21:00:00Z'));

    expect(cashLine(open!.differences)).toMatchObject({ expected: 90_000_000n, real: 90_000_000n, difference: 0n });
    expect(cashLine(open!.accounts)).toMatchObject({ balance: 90_000_000n });
  });

  it('keeps the control of the minutes of a reconciliation closed since then with the General only', async () => {
    await closeMeeting();
    const next = await openReconciliation(db, a.treasurerId, new Date('2026-12-20T20:00:00Z'));
    await noteRealMoney(db, a.treasurerId, { reconciliationId: next.id, accountId: a.cashId, amount: '900.000', note: '' });
    await closeReconciliation(db, a.treasurerId, { reconciliationId: next.id, attendeeIds: [a.treasurerId] });
    const before = await getMinutes(db, a.treasurerId, next.id);

    await recordOutflow(db, a.treasurerId, titheOfTithes.id, { date: '2026-12-21', concept: 'Líder de alabanza', amount: '100.000' });

    expect(cashLine(before!.sheet.control!.accounts)).toMatchObject({ expected: 90_000_000n, difference: 0n });
    expect(await getMinutes(db, a.treasurerId, next.id)).toEqual(before);
  });

  it('asks for no real money in a deactivated account that only holds money of a set-aside fund', async () => {
    const ministry = await createMinistry(db, a.treasurerId, { name: 'Damas' });
    await oldEntry(a, { type: 'INCOME', date: '2026-12-01', concept: 'Ofrenda protemplo', amount: '50000.00', fundId: titheOfTithes.id, accountId: a.nequiId });
    await oldEntry(a, { type: 'EXPENSE', date: '2026-12-02', concept: 'Gasto viejo', amount: '1.00', fundId: titheOfTithes.id, accountId: a.cashId, ministryId: ministry.id });
    const meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));

    const { open } = await getReconciliations(db, a.treasurerId, new Date('2026-12-06T21:00:00Z'));

    expect(open!.differences.map((line) => [line.accountId, line.expected])).toEqual([
      [a.cashId, 0n],
      [a.nequiId, 0n],
    ]);
    expect(meeting).toBeTruthy();
  });
});

describe('the Libro is the book of the fund General', () => {
  it('shows the distribution as money that leaves the General, and what each account holds of it', async () => {
    await closeMeeting();

    const book = await getLedger(db, a.treasurerId);

    expect(book.rows.map(({ concept, income, expense, balance }) => ({ concept, income, expense, balance }))).toEqual([
      { concept: 'Diezmo', income: 100_000_000n, expense: null, balance: 100_000_000n },
      { concept: 'Traslado al Diezmo de diezmos', income: null, expense: 10_000_000n, balance: 90_000_000n },
    ]);
    expect(book.total).toBe(90_000_000n);
    expect(book.byAccount.find((line) => line.accountId === a.cashId)?.balance).toBe(90_000_000n);
    expect((await getAccountCatalog(db, a.treasurerId)).total).toBe(90_000_000n);
  });

  it('records no income, expense nor transfer between accounts of a set-aside fund, and saves nothing', async () => {
    const ministry = await createMinistry(db, a.treasurerId, { name: 'Damas' });
    const base = { date: '2026-12-07', concept: 'Inventado', amount: '10.000', fundId: titheOfTithes.id };

    await expect(recordIncome(db, a.treasurerId, { ...base, accountId: a.cashId })).rejects.toThrow(
      'El ingreso va al fondo General: un fondo apartado solo recibe plata del reparto.',
    );
    await expect(
      recordExpense(db, a.treasurerId, { ...base, accountId: a.cashId, ministryId: ministry.id, lineItemId: '', relatedParty: false }),
    ).rejects.toThrow('El gasto sale del fondo General: lo que sale de un fondo apartado es una salida, en el libro del fondo.');
    await expect(
      recordAccountTransfer(db, a.treasurerId, { ...base, fromAccountId: a.cashId, toAccountId: a.nequiId }),
    ).rejects.toThrow('El traslado entre cuentas es del fondo General: la plata de un fondo apartado no está en una cuenta.');
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('leaves the old entries of a set-aside fund to the book of their fund, where they are reversed', async () => {
    const ministry = await createMinistry(db, a.treasurerId, { name: 'Alabanzas' });
    await closeMeeting();
    const old = await oldEntry(a, {
      type: 'EXPENSE',
      date: '2026-12-08',
      concept: 'Pago al baterista',
      amount: '40000.00',
      fundId: titheOfTithes.id,
      accountId: a.cashId,
      ministryId: ministry.id,
    });
    const second = await openReconciliation(db, a.treasurerId, new Date('2026-12-20T20:00:00Z'));
    await closeReconciliation(db, a.treasurerId, { reconciliationId: second.id, attendeeIds: [a.treasurerId] });

    expect((await getLedger(db, a.treasurerId)).rows.map((row) => row.id)).not.toContain(old);
    expect(await getEntryRow(db, a.treasurerId, old)).toMatchObject({ id: old, fundId: titheOfTithes.id, reversible: true });

    await reverseEntry(db, a.treasurerId, old, { reason: 'Se pagó con una salida' }, new Date('2026-12-21T15:00:00Z'));

    const fund = await getFundLedger(db, a.treasurerId, titheOfTithes.id);
    expect(fund!.rows.slice(0, 2).map(({ concept, in: came, out }) => ({ concept, in: came, out }))).toEqual([
      { concept: 'Anulación: Pago al baterista', in: 4_000_000n, out: null },
      { concept: 'Pago al baterista', in: null, out: 4_000_000n },
    ]);
    expect(fund!.balance).toBe(10_000_000n);
    expect((await getLedger(db, a.treasurerId)).rows.map((row) => row.concept)).not.toContain('Anulación: Pago al baterista');
  });

  it('gives no row of an entry of another church', async () => {
    const old = await oldEntry(a, { type: 'INCOME', date: '2026-12-01', concept: 'Ofrenda vieja', amount: '1000.00', fundId: titheOfTithes.id, accountId: a.cashId });

    expect(await getEntryRow(db, b.treasurerId, old)).toBeNull();
    expect(await getEntryRow(db, a.pastorId, old)).toMatchObject({ id: old });
  });
});
