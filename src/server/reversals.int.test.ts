import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  deleteEntry,
  editEntry,
  getAuditEntry,
  getLedger,
  getReconciliations,
  listFunds,
  listAuditLog,
  NotAllowedError,
  openReconciliation,
  recordIncome,
  reverseEntry,
  TreasuryError,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let offerings: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  offerings = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const NOW = new Date('2026-12-12T23:00:00Z');
const income = (date = '2026-12-04', concept = 'Ofrenda del jueves') =>
  recordIncome(db, a.treasurerId, { date, concept, amount: '100.000', fundId: offerings.id, incomeClass: 'OFFERING', accountId: a.cashId });

async function closeNow(day: string) {
  const { id } = await openReconciliation(db, a.treasurerId, new Date(`${day}T20:00:00Z`));
  await closeReconciliation(db, a.treasurerId, { reconciliationId: id, attendeeIds: [a.treasurerId] });
  return id;
}

async function reconciled() {
  const entry = await income();
  await closeNow('2026-12-06');
  return entry;
}

const reversalLog = async (churchId: string) => (await auditLog(churchId)).filter((entry) => entry.action === 'entry.reversed');
const WHY = { reason: 'Se registró dos veces.' };

describe('reverseEntry', () => {
  it('records the inverse movement of today, pending, keeps the original and writes the audit log', async () => {
    const original = await reconciled();

    const reversal = await reverseEntry(db, a.treasurerId, original.id, WHY, NOW);

    expect(reversal).toMatchObject({ type: 'REVERSAL', date: '2026-12-12', reversesId: original.id, reconciliationId: null });
    const book = await getLedger(db, a.treasurerId);
    expect(book.rows).toEqual([
      expect.objectContaining({ id: original.id, reconciled: true, reversed: true, income: 10_000_000n }),
      expect.objectContaining({ id: reversal.id, reconciled: false, expense: 10_000_000n, reversal: { reason: WHY.reason } }),
    ]);
    expect(book.total).toBe(0n);
    expect(book.byAccount.map((item) => item.balance)).toEqual([0n, 0n]);
    expect(await reversalLog(a.churchId)).toEqual([
      expect.objectContaining({
        userId: a.treasurerId,
        entity: 'Entry',
        entityId: original.id,
        before: { type: 'INCOME', concept: 'Ofrenda del jueves', amount: '100000.00', voided: false },
        after: {
          type: 'INCOME',
          concept: 'Ofrenda del jueves',
          amount: '100000.00',
          voided: true,
          reversalReason: WHY.reason,
          reversalId: reversal.id,
        },
      }),
    ]);
    const [{ id }] = (await listAuditLog(db, a.pastorId)).rows;
    expect(await getAuditEntry(db, a.pastorId, id)).toMatchObject({
      label: { sentence: 'anuló un ingreso' },
      reversal: [expect.objectContaining({ field: 'Monto', after: '$100.000' }), expect.objectContaining({ field: 'Motivo' })],
    });
  });

  it('is taken by the next reconciliation, with a forgotten movement of an already reconciled fortnight', async () => {
    const original = await reconciled();
    const reversal = await reverseEntry(db, a.treasurerId, original.id, WHY, NOW);
    const forgotten = await income('2026-11-28', 'Ofrenda olvidada');

    await openReconciliation(db, a.treasurerId, new Date('2026-12-20T20:00:00Z'));
    const { open } = await getReconciliations(db, a.treasurerId);
    expect(open!.pending.map((entry) => entry.id)).toEqual([forgotten.id, reversal.id]);

    await closeReconciliation(db, a.treasurerId, { reconciliationId: open!.id, attendeeIds: [a.treasurerId] });
    expect((await getLedger(db, a.treasurerId)).rows.every((row) => row.reconciled)).toBe(true);
  });

  it('refuses a pending one, a second reversal, an empty reason and the reversal of a reversal, without a trace', async () => {
    const original = await reconciled();
    const pending = await income('2026-12-10');
    await expect(reverseEntry(db, a.treasurerId, pending.id, WHY, NOW)).rejects.toThrow(/está pendiente/);
    await expect(reverseEntry(db, a.treasurerId, original.id, { reason: ' ' }, NOW)).rejects.toThrow(/motivo/);
    expect(await reversalLog(a.churchId)).toEqual([]);

    const reversal = await reverseEntry(db, a.treasurerId, original.id, WHY, NOW);
    await expect(reverseEntry(db, a.treasurerId, original.id, WHY, NOW)).rejects.toThrow(/ya está anulado/);
    await closeNow('2026-12-13');
    await expect(reverseEntry(db, a.treasurerId, reversal.id, WHY, NOW)).rejects.toThrow(/no se anula/);
    expect(await reversalLog(a.churchId)).toHaveLength(1);
  });

  it('makes only one when two arrive at once', async () => {
    const original = await reconciled();
    const results = await Promise.allSettled([
      reverseEntry(db, a.treasurerId, original.id, WHY, NOW),
      reverseEntry(db, a.treasurerId, original.id, WHY, NOW),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((results.find((result) => result.status === 'rejected') as PromiseRejectedResult).reason).toBeInstanceOf(TreasuryError);
    expect(await reversalLog(a.churchId)).toHaveLength(1);
  });

  it('is not edited while pending, but can be deleted and made again', async () => {
    const original = await reconciled();
    const reversal = await reverseEntry(db, a.treasurerId, original.id, WHY, NOW);
    const input = { date: '2026-12-12', concept: 'Otra', amount: '1', fundId: offerings.id, accountId: a.cashId, memberId: '', ministryId: '', lineItemId: '', relatedParty: false };
    await expect(editEntry(db, a.treasurerId, reversal.id, input)).rejects.toThrow(/no se edita/);

    await deleteEntry(db, a.treasurerId, reversal.id);
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([expect.objectContaining({ reversed: false, reversible: true })]);
    await reverseEntry(db, a.treasurerId, original.id, WHY, NOW);
  });

  it('is only for the treasurer', async () => {
    const original = await reconciled();
    await expect(reverseEntry(db, a.pastorId, original.id, WHY, NOW)).rejects.toThrow(NotAllowedError);
    expect((await getLedger(db, a.pastorId)).rows).toHaveLength(1);
  });

  it('cannot touch or see the movements of another church', async () => {
    const original = await reconciled();
    await expect(reverseEntry(db, b.treasurerId, original.id, WHY, NOW)).rejects.toThrow('El movimiento no existe.');
    await reverseEntry(db, a.treasurerId, original.id, WHY, NOW);
    expect((await getLedger(db, b.treasurerId)).rows).toEqual([]);
    expect(await reversalLog(b.churchId)).toEqual([]);
  });
});

describe('the database keeps reversals honest, even if the service is skipped', () => {
  const insert = (church: Church, over: { reversesId: string | null; amount?: string; reason?: string | null; fundId: string }) =>
    asApp({ churchId: church.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, recorded_by, reverses_id, reversal_reason)
         VALUES ($1, $2, 'REVERSAL', '2026-12-12', 'Anulación', $3, $4, 'OFFERING', (SELECT id FROM money_accounts WHERE kind = 'CASH'), $5, $6, $7)`,
        [randomUUID(), church.churchId, over.amount ?? '100000', over.fundId, church.treasurerId, over.reversesId, over.reason === undefined ? 'x' : over.reason],
      ),
    );

  it('refuses a reversal without original or reason, with other money, or of a pending entry', async () => {
    const original = await reconciled();
    const pending = await income('2026-12-10');
    await expect(insert(a, { reversesId: null, fundId: offerings.id })).rejects.toThrow(/check constraint|reversal/);
    await expect(insert(a, { reversesId: original.id, reason: null, fundId: offerings.id })).rejects.toThrow(/check constraint/);
    await expect(insert(a, { reversesId: original.id, amount: '1', fundId: offerings.id })).rejects.toThrow(/inverse/);
    await expect(insert(a, { reversesId: pending.id, fundId: offerings.id })).rejects.toThrow(/reconciled/);
    await insert(a, { reversesId: original.id, fundId: offerings.id });
  });

  it('refuses a reversal that points to an entry of another church', async () => {
    const original = await reconciled();
    const fund = (await listFunds(db, b.treasurerId)).find((one) => one.kind === 'GENERAL')!;
    await expect(insert(b, { reversesId: original.id, fundId: fund.id })).rejects.toThrow(/reversal|foreign key/);
  });
});
