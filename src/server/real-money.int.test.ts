import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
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

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  offeringsId = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'OFFERINGS')!.id;
  await income('500.000', 'CASH');
  await income('200.000', 'TRANSFER');
  meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const income = (amount: string, channel: string) =>
  recordIncome(db, a.treasurerId, { date: '2026-12-04', concept: 'Ofrenda', amount, fundId: offeringsId, accountId: channel === 'CASH' ? a.cashId : a.nequiId });
const note = (channel: string, amount: string, text = '', reconciliationId = meeting.id) =>
  noteRealMoney(db, a.treasurerId, { reconciliationId, channel, amount, note: text });
const openDifferences = async (userId = a.treasurerId) => (await getReconciliations(db, userId)).open!.differences;
const close = (reconciliationId = meeting.id) =>
  closeReconciliation(db, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });
const noted = async () => (await auditLog(a.churchId)).filter((entry) => entry.action === 'reconciliation.realMoneyNoted');

describe('noteRealMoney', () => {
  it('keeps the real money of each channel and shows its difference with the book', async () => {
    await note('CASH', '480.000', 'Falta un recibo del aseo');

    expect(await openDifferences()).toEqual([
      { channel: 'CASH', expected: 50_000_000n, real: 48_000_000n, difference: -2_000_000n, note: 'Falta un recibo del aseo' },
      { channel: 'TRANSFER', expected: 20_000_000n, real: null, difference: null, note: null },
    ]);
    await note('TRANSFER', '0');
    expect((await openDifferences())[1]).toMatchObject({ real: 0n, difference: -20_000_000n, note: null });
  });

  it('lets the pastor read the differences', async () => {
    await note('CASH', '480.000', 'Falta un recibo');

    expect(await openDifferences(a.pastorId)).toEqual(await openDifferences());
  });

  it('writes the audit log with what was there before, and nothing when nothing changes', async () => {
    await note('CASH', '480.000');
    await note('CASH', '480.000');
    await note('CASH', '500.000', 'Apareció el billete');

    expect(await noted()).toEqual([
      expect.objectContaining({
        entityId: meeting.id,
        before: { realCash: null, cashNote: null },
        after: { realCash: '480000.00', cashNote: null },
      }),
      expect.objectContaining({
        before: { realCash: '480000.00', cashNote: null },
        after: { realCash: '500000.00', cashNote: 'Apareció el billete' },
      }),
    ]);
  });

  it('saves nothing when it is rejected', async () => {
    await expect(note('CASH', '')).rejects.toBeInstanceOf(TreasuryError);

    expect((await openDifferences())[0].real).toBeNull();
    expect(await noted()).toEqual([]);
  });

  it('does not touch the reconciliation of another church', async () => {
    const other = await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));

    await expect(note('CASH', '1.000', '', other.id)).rejects.toThrow('No hay una conciliación abierta.');

    expect((await getReconciliations(db, b.treasurerId)).open!.differences[0].real).toBeNull();
  });
});

describe('closing with a difference', () => {
  it('closes and keeps the difference and its note, even if the book moves later', async () => {
    await note('CASH', '480.000', 'Falta un recibo del aseo');
    await note('TRANSFER', '200.000');

    await close();
    await income('90.000', 'CASH');

    expect((await getReconciliations(db, a.treasurerId)).closed[0].differences).toEqual([
      { channel: 'CASH', expected: 50_000_000n, real: 48_000_000n, difference: -2_000_000n, note: 'Falta un recibo del aseo' },
      { channel: 'TRANSFER', expected: 20_000_000n, real: 20_000_000n, difference: 0n, note: null },
    ]);
  });

  it('closes also with nothing noted', async () => {
    await close();

    expect((await getReconciliations(db, a.treasurerId)).closed[0].differences.map(({ real }) => real)).toEqual([null, null]);
  });

  it('does not change what a closed one has noted, not even skipping the service', async () => {
    await note('CASH', '480.000');
    await close();

    await expect(note('CASH', '500.000')).rejects.toThrow('La conciliación ya está cerrada');
    await expect(
      asApp({ churchId: a.churchId }, (client) =>
        client.query('UPDATE reconciliations SET real_cash = 1 WHERE id = $1', [meeting.id]),
      ),
    ).rejects.toThrow('is closed');
  });
});
