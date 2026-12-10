import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { closeReconciliation, listFunds, noteRealMoney, openReconciliation } from './treasury';

// What the database itself keeps true of the account of an entry, even if the
// service is skipped (spec #155, issue #161).

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let offeringsId: string;
let meetingId: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  offeringsId = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  meetingId = (await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'))).id;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const query = (sql: string, values: unknown[] = []) => asApp({ churchId: a.churchId }, (client) => client.query(sql, values));

/** An offering written straight in SQL, in the account given. */
async function offering(accountId: string | null, mark: 'loose_cash_of_id' | 'counted_transfer_of_id' | null = null) {
  const id = randomUUID();
  await query(
    `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, recorded_by${mark ? `, ${mark}` : ''})
     VALUES ($1, $2, 'INCOME', '2026-12-06', 'Directo', 1000, $3, 'OFFERING', $4, $5${mark ? ', $6' : ''})`,
    [id, a.churchId, offeringsId, accountId, a.treasurerId, ...(mark ? [meetingId] : [])],
  );
  return id;
}

const moveTo = (entryId: string, accountId: string) => query('UPDATE entries SET account_id = $2 WHERE id = $1', [entryId, accountId]);

describe('an entry', () => {
  it('has no channel: only its account says where the money is', async () => {
    const columns = await ownerPool.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public'
        AND column_name IN ('channel', 'to_channel', 'real_cash', 'cash_note', 'real_transfer', 'transfer_note')`);

    expect(columns.rows).toEqual([]);
    await offering(a.nequiId);
  });

  it('needs its account, one of its church', async () => {
    await expect(offering(null)).rejects.toThrow(/"account_id"/);
    await expect(offering(b.cashId)).rejects.toThrow(/foreign key/);
  });
});

describe('what the count records', () => {
  it('keeps the loose cash in Efectivo, also when it is corrected', async () => {
    await expect(offering(a.nequiId, 'loose_cash_of_id')).rejects.toThrow('loose cash is in the account Efectivo');

    const saved = await offering(a.cashId, 'loose_cash_of_id');

    await expect(moveTo(saved, a.nequiId)).rejects.toThrow('loose cash is in the account Efectivo');
  });

  it('keeps a transfer of the count in a digital account, also when it is corrected', async () => {
    await expect(offering(a.cashId, 'counted_transfer_of_id')).rejects.toThrow('a transfer of the count is in a digital account');

    const saved = await offering(a.nequiId, 'counted_transfer_of_id');

    await expect(moveTo(saved, a.cashId)).rejects.toThrow('a transfer of the count is in a digital account');
  });
});

describe('the real money', () => {
  it('does not change once its reconciliation is closed, and another church does not see it', async () => {
    await noteRealMoney(db, a.treasurerId, { reconciliationId: meetingId, accountId: a.cashId, amount: '480.000', note: '' });
    await closeReconciliation(db, a.treasurerId, { reconciliationId: meetingId, attendeeIds: [a.treasurerId] });

    await expect(query('UPDATE reconciliation_real_money SET amount = 1')).rejects.toThrow('is closed');
    await expect(query('DELETE FROM reconciliation_real_money')).rejects.toThrow('is closed');
    const seenByB = await asApp({ churchId: b.churchId }, async (client) =>
      (await client.query('SELECT count(*)::int AS total FROM reconciliation_real_money')).rows[0].total,
    );
    expect(seenByB).toBe(0);
  });
});
