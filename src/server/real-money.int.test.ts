import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { addAccount, auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  getReconciliations,
  listFunds,
  noteRealMoney,
  openReconciliation,
  recordIncome,
  TreasuryError,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let meeting: { id: string };
let offeringsId: string;
let pastorNequi: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  offeringsId = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  pastorNequi = await addAccount(a, 'Nequi del pastor');
  await income('500.000', a.cashId);
  await income('200.000', a.nequiId);
  await income('70.000', pastorNequi);
  meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const income = (amount: string, accountId: string) =>
  recordIncome(db, a.treasurerId, { date: '2026-12-04', concept: 'Ofrenda', amount, fundId: offeringsId, incomeClass: 'OFFERING', accountId });
const note = (accountId: string, amount: string, text = '', reconciliationId = meeting.id) =>
  noteRealMoney(db, a.treasurerId, { reconciliationId, accountId, amount, note: text });
const line = (accountId: string, name: string, expected: bigint, extra: object = {}) => ({
  accountId,
  name,
  kind: name === 'Efectivo' ? 'CASH' : 'REGULAR',
  active: true,
  expected,
  real: null,
  difference: null,
  note: null,
  ...extra,
});
const openDifferences = async (userId = a.treasurerId) => (await getReconciliations(db, userId)).open!.differences;
const close = (reconciliationId = meeting.id) =>
  closeReconciliation(db, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });
const noted = async () => (await auditLog(a.churchId)).filter((entry) => entry.action === 'reconciliation.realMoneyNoted');

describe('noteRealMoney', () => {
  it('keeps the real money of each of the three accounts and shows its difference with the book', async () => {
    await note(a.cashId, '480.000', 'Falta un recibo del aseo');
    await note(pastorNequi, '75.000');

    expect(await openDifferences()).toEqual([
      line(a.cashId, 'Efectivo', 50_000_000n, { real: 48_000_000n, difference: -2_000_000n, note: 'Falta un recibo del aseo' }),
      line(a.nequiId, 'Nequi del tesorero', 20_000_000n),
      line(pastorNequi, 'Nequi del pastor', 7_000_000n, { real: 7_500_000n, difference: 500_000n }),
    ]);
    await note(a.nequiId, '0');
    expect((await openDifferences())[1]).toMatchObject({ real: 0n, difference: -20_000_000n, note: null });
  });

  it('shows a deactivated account while it has a balance, and takes its real money', async () => {
    const closing = await addAccount(a, 'Cuenta que se cierra');
    await income('1.000', closing);
    await asApp({ churchId: a.churchId }, (client) => client.query('UPDATE money_accounts SET active = false WHERE id = $1', [closing]));
    await addAccount(a, 'Cuenta vacía desactivada', false);

    await note(closing, '1.000');

    expect((await openDifferences()).map((difference) => difference)).toMatchObject([
      { name: 'Efectivo' },
      { name: 'Nequi del tesorero' },
      { name: 'Nequi del pastor' },
      { name: 'Cuenta que se cierra', active: false, difference: 0n },
    ]);
  });

  it('lets the pastor read the differences', async () => {
    await note(a.cashId, '480.000', 'Falta un recibo');

    expect(await openDifferences(a.pastorId)).toEqual(await openDifferences());
  });

  it('writes the audit log with the account and what was there before, and nothing when nothing changes', async () => {
    await note(pastorNequi, '480.000');
    await note(pastorNequi, '480.000');
    await note(pastorNequi, '500.000', 'Apareció el billete');

    expect(await noted()).toEqual([
      expect.objectContaining({
        entityId: meeting.id,
        before: { accountId: pastorNequi, realMoney: null, realMoneyNote: null },
        after: { accountId: pastorNequi, realMoney: '480000.00', realMoneyNote: null },
      }),
      expect.objectContaining({
        before: { accountId: pastorNequi, realMoney: '480000.00', realMoneyNote: null },
        after: { accountId: pastorNequi, realMoney: '500000.00', realMoneyNote: 'Apareció el billete' },
      }),
    ]);
  });

  it('saves nothing when it is rejected, nor takes the account of another church', async () => {
    await expect(note(a.cashId, '')).rejects.toBeInstanceOf(TreasuryError);
    await expect(note(b.cashId, '1.000')).rejects.toThrow('La cuenta no existe.');

    expect((await openDifferences())[0].real).toBeNull();
    expect(await noted()).toEqual([]);
  });

  it('does not touch the reconciliation of another church', async () => {
    const other = await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));

    await expect(note(a.cashId, '1.000', '', other.id)).rejects.toThrow('No hay una conciliación abierta.');

    expect((await getReconciliations(db, b.treasurerId)).open!.differences[0].real).toBeNull();
  });
});

describe('closing with a difference', () => {
  it('closes and keeps the difference and its note of each account, even if the book moves later', async () => {
    await note(a.cashId, '480.000', 'Falta un recibo del aseo');
    await note(a.nequiId, '200.000');

    await close();
    await income('90.000', a.cashId);
    await addAccount(a, 'Cuenta creada después');

    expect((await getReconciliations(db, a.treasurerId)).closed[0].differences).toEqual([
      line(a.cashId, 'Efectivo', 50_000_000n, { real: 48_000_000n, difference: -2_000_000n, note: 'Falta un recibo del aseo' }),
      line(a.nequiId, 'Nequi del tesorero', 20_000_000n, { real: 20_000_000n, difference: 0n }),
      line(pastorNequi, 'Nequi del pastor', 7_000_000n),
    ]);
  });

  it('closes also with nothing noted', async () => {
    await close();

    expect((await getReconciliations(db, a.treasurerId)).closed[0].differences.map(({ real }) => real)).toEqual([null, null, null]);
  });

  it('does not change what a closed one has noted, not even skipping the service', async () => {
    await note(a.cashId, '480.000');
    await close();

    await expect(note(a.cashId, '500.000')).rejects.toThrow('La conciliación ya está cerrada');
    await expect(
      asApp({ churchId: a.churchId }, (client) =>
        client.query('UPDATE reconciliations SET counted_cash = 1 WHERE id = $1', [meeting.id]),
      ),
    ).rejects.toThrow('is closed');
  });
});
