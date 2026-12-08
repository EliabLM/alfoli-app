import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createMember,
  editEntry,
  getLedger,
  getReconciliations,
  listFunds,
  openReconciliation,
  recordEnvelope,
  recordIncome,
  saveLooseCash,
  TreasuryError,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let meeting: { id: string };
let memberId: string;
let fundId: Record<'TITHES' | 'OFFERINGS', string>;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  const funds = await listFunds(db, a.treasurerId);
  fundId = {
    TITHES: funds.find((fund) => fund.kind === 'TITHES')!.id,
    OFFERINGS: funds.find((fund) => fund.kind === 'OFFERINGS')!.id,
  };
  memberId = (await createMember(db, a.treasurerId, { name: 'Familia Ríos Prueba', type: 'FAMILY' })).id;
  meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const envelope = (amount = '120.000') => recordEnvelope(db, a.treasurerId, { reconciliationId: meeting.id, memberId, amount });
const looseCash = (amount: string) => saveLooseCash(db, a.treasurerId, { reconciliationId: meeting.id, amount });
const sheet = async () => (await getReconciliations(db, a.treasurerId)).open!.count;
const entryLog = async () => (await auditLog(a.churchId)).filter((entry) => entry.entity === 'Entry');
const close = () => closeReconciliation(db, a.treasurerId, { reconciliationId: meeting.id, attendeeIds: [a.treasurerId] });

describe('recordEnvelope', () => {
  it('records a pending cash tithe with its member and writes the audit log', async () => {
    const saved = await envelope();

    expect(saved).toMatchObject({ date: '2026-11-30', fundId: fundId.TITHES, channel: 'CASH', memberId, reconciliationId: null });
    expect((await sheet()).envelopes).toMatchObject({ total: 12_000_000n, lines: [{ id: saved.id, memberName: 'Familia Ríos Prueba' }] });
    expect(await entryLog()).toEqual([
      expect.objectContaining({ action: 'entry.created', entityId: saved.id, after: expect.objectContaining({ amount: '120000.00', memberId }) }),
    ]);
  });

  it('does not count into a closed reconciliation or into that of another church', async () => {
    const other = await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));
    await expect(recordEnvelope(db, a.treasurerId, { reconciliationId: other.id, memberId, amount: '1.000' })).rejects.toThrow(
      'No hay una conciliación abierta.',
    );
    await close();
    await expect(envelope()).rejects.toThrow('La conciliación ya está cerrada');
    expect(await entryLog()).toEqual([]);
  });

  it('does not take the member of another church', async () => {
    const other = (await createMember(db, b.treasurerId, { name: 'Persona Ajena', type: 'PERSON' })).id;

    await expect(recordEnvelope(db, a.treasurerId, { reconciliationId: meeting.id, memberId: other, amount: '1.000' })).rejects.toBeInstanceOf(
      TreasuryError,
    );
  });
});

describe('saveLooseCash', () => {
  it('keeps one cash offering per meeting: saving again corrects it, and both are in the audit log', async () => {
    const first = await looseCash('300.000');
    const second = await looseCash('350.000');

    expect(second.id).toBe(first.id);
    expect((await getLedger(db, a.treasurerId)).rows).toHaveLength(1);
    expect((await sheet()).looseCash).toMatchObject({ id: first.id, amount: 35_000_000n, concept: 'Ofrenda suelta' });
    expect(await entryLog()).toEqual([
      expect.objectContaining({ action: 'entry.created', entityId: first.id }),
      expect.objectContaining({
        action: 'entry.updated',
        entityId: first.id,
        before: expect.objectContaining({ amount: '300000.00' }),
        after: expect.objectContaining({ amount: '350000.00' }),
      }),
    ]);
  });

  it('writes nothing when the amount is the same', async () => {
    await looseCash('300.000');
    await looseCash('300.000');

    expect(await entryLog()).toHaveLength(1);
  });

  it('records a new one if the previous was moved to another fund in the book', async () => {
    const first = await looseCash('300.000');
    await editEntry(db, a.treasurerId, first.id, {
      date: first.date,
      concept: first.concept,
      amount: '300.000',
      fundId: fundId.TITHES,
      channel: 'CASH',
      memberId,
      ministryId: '',
      lineItemId: '',
      relatedParty: false,
    });

    const second = await looseCash('50.000');

    expect(second.id).not.toBe(first.id);
    expect((await sheet()).looseCash?.id).toBe(second.id);
  });

  it('the database keeps one per meeting and refuses a mark on another church, even if the service is skipped', async () => {
    const first = await looseCash('300.000');
    const other = await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));
    const insert = (reconciliationId: string) =>
      asApp({ churchId: a.churchId }, (client) =>
        client.query(
          `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, channel, recorded_by, loose_cash_of_id)
           VALUES (gen_random_uuid(), $1, 'INCOME', '2026-12-06', 'Otra', 1000, $2, 'CASH', $3, $4)`,
          [a.churchId, fundId.OFFERINGS, a.treasurerId, reconciliationId],
        ),
      );

    await expect(insert(meeting.id)).rejects.toThrow(/entries_one_loose_cash/);
    await expect(insert(other.id)).rejects.toThrow(/foreign key/);
    expect(first.looseCashOfId).toBe(meeting.id);
  });
});

describe('closing after the count', () => {
  it('takes what was counted at the meeting and the transfers recorded before, which keep their total', async () => {
    await recordIncome(db, a.treasurerId, { date: '2026-12-02', concept: 'Diezmo', amount: '200.000', fundId: fundId.TITHES, channel: 'TRANSFER', memberId });
    expect((await sheet()).transfers.total).toBe(20_000_000n);

    await envelope();
    await looseCash('350.000');
    expect((await sheet()).transfers.total).toBe(20_000_000n);
    await close();

    const { closed } = await getReconciliations(db, a.treasurerId);
    // The three counted and the transfer to the Diezmo de diezmos the closing records.
    expect(closed[0]).toMatchObject({ id: meeting.id, entryCount: 4 });
    expect((await getLedger(db, a.treasurerId)).rows.every((row) => row.reconciled)).toBe(true);
    await expect(looseCash('1.000')).rejects.toThrow('La conciliación ya está cerrada');
  });

  it('another church counts nothing of this one', async () => {
    await envelope();
    await looseCash('350.000');
    await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));

    const { open } = await getReconciliations(db, b.treasurerId);

    expect(open!.count).toMatchObject({ envelopes: { total: 0n }, looseCash: null });
  });
});
