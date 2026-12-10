import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  getMinutes,
  getReconciliations,
  listFunds,
  noteCountedCash,
  openReconciliation,
  recordIncome,
  recordLooseCash,
  reverseEntry,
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
  offeringsId = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const income = (amount: string, where: 'cash' | 'nequi' = 'cash') =>
  recordIncome(db, a.treasurerId, { date: '2026-12-04', concept: 'Ofrenda del culto', amount, fundId: offeringsId, incomeClass: 'OFFERING', accountId: where === 'cash' ? a.cashId : a.nequiId });
const offering = (amount: string) => recordLooseCash(db, a.treasurerId, { reconciliationId: meeting.id, amount, concept: '' });
const note = (amount: string, userId = a.treasurerId, reconciliationId = meeting.id) =>
  noteCountedCash(db, userId, { reconciliationId, amount });
const open = async (userId = a.treasurerId) => (await getReconciliations(db, userId)).open!;
const close = (reconciliationId = meeting.id) =>
  closeReconciliation(db, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });
const noted = async () => (await auditLog(a.churchId)).filter((entry) => entry.action === 'reconciliation.countedCashNoted');

describe('noteCountedCash', () => {
  it('keeps the counted cash and compares it with what was recorded in cash', async () => {
    await offering('300.000');
    await income('20.000');
    await income('90.000', 'nequi');

    expect((await open()).countedCash).toMatchObject({ counted: null, status: 'UNNOTED', registered: 32_000_000n });
    await note('370.000');
    expect((await open()).countedCash).toMatchObject({ counted: 37_000_000n, status: 'MISSING', difference: 5_000_000n });
    await note('320.000');
    expect((await open()).countedCash).toMatchObject({ counted: 32_000_000n, status: 'SQUARE', difference: 0n });
    // The pastor reads the same.
    expect((await open(a.pastorId)).countedCash).toEqual((await open()).countedCash);
  });

  it('is not a movement: balances and real money stay', async () => {
    await offering('300.000');
    const before = await open();
    await note('500.000');

    const after = await open();
    expect(after.pending).toEqual(before.pending);
    expect(after.differences).toEqual(before.differences);
  });

  it('writes the audit log with what was there before, and nothing when nothing changes', async () => {
    await note('370.000');
    await note('370.000');
    await note('320.000');

    expect(await noted()).toEqual([
      expect.objectContaining({ entityId: meeting.id, before: { countedCash: null }, after: { countedCash: '370000.00' } }),
      expect.objectContaining({ before: { countedCash: '370000.00' }, after: { countedCash: '320000.00' } }),
    ]);
  });

  it('only the treasurer of the church notes it, and no other church sees it', async () => {
    await note('370.000');

    await expect(note('1.000', a.pastorId)).rejects.toThrow('Solo el tesorero');
    await expect(note('1.000', b.treasurerId)).rejects.toThrow('No hay una conciliación abierta.');
    await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));
    expect((await open(b.treasurerId)).countedCash).toMatchObject({ counted: null });
    expect((await open()).countedCash).toMatchObject({ counted: 37_000_000n });
  });

  it('is kept in the minutes with its difference, which never keeps it from closing', async () => {
    await offering('300.000');
    await note('370.000');
    await close();

    const minutes = await getMinutes(db, a.treasurerId, meeting.id);
    expect(minutes!.countedCash).toMatchObject({
      counted: 37_000_000n,
      registered: 30_000_000n,
      status: 'MISSING',
      difference: 7_000_000n,
    });
    await expect(note('1.000')).rejects.toThrow(TreasuryError);
    await expect(note('1.000')).rejects.toThrow('ya está cerrada');
  });

  it('takes away in the next one the cash income reversed, and the old minutes do not change', async () => {
    const original = await offering('300.000');
    await note('300.000');
    await close();
    await reverseEntry(db, a.treasurerId, original.id, { reason: 'Se anotó dos veces' }, new Date('2026-12-12T15:00:00Z'));
    const next = await openReconciliation(db, a.treasurerId, new Date('2026-12-20T20:00:00Z'));
    await recordLooseCash(db, a.treasurerId, { reconciliationId: next.id, amount: '500.000', concept: '' });

    expect((await open()).countedCash).toMatchObject({ reversals: -30_000_000n, registered: 20_000_000n });
    expect((await getMinutes(db, a.treasurerId, meeting.id))!.countedCash).toMatchObject({ status: 'SQUARE' });
  });

  it('leaves the minutes without it when it was not noted', async () => {
    await offering('300.000');
    await close();

    expect((await getMinutes(db, a.treasurerId, meeting.id))!.countedCash).toBeNull();
  });
});
