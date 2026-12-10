import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  createMoneyAccount,
  listFunds,
  noteRealMoney,
  openOpeningBalances,
  openReconciliation,
  recordCountTransfer,
  saveOpeningBalances,
  TreasuryError,
} from './treasury';

// The id of an account comes from the browser: one of another church is refused
// wherever the reconciliation takes it (issue 160).

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let offeringsId: string;
/** An account of the other church. */
let foreignId: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  const b = await makeChurch(db, 'Iglesia B');
  foreignId = (await createMoneyAccount(db, b.treasurerId, { name: 'Nequi de la B' })).id;
  offeringsId = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'OFFERINGS')!.id;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const written = async () =>
  (await ownerPool.query('SELECT (SELECT count(*) FROM entries)::int AS entries, (SELECT count(*) FROM reconciliation_real_money)::int AS "realMoney"'))
    .rows[0];

/** Refused with `message`, and neither money nor a line of the log is written. */
async function refused(operation: () => Promise<unknown>, message: string) {
  const logged = (await auditLog(a.churchId)).length;
  const attempt = operation();
  await expect(attempt).rejects.toBeInstanceOf(TreasuryError);
  await expect(attempt).rejects.toThrow(message);
  expect(await written()).toEqual({ entries: 0, realMoney: 0 });
  expect(await auditLog(a.churchId)).toHaveLength(logged);
}

describe('an account of another church', () => {
  it('takes no real money', async () => {
    const meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));

    await refused(
      () => noteRealMoney(db, a.treasurerId, { reconciliationId: meeting.id, accountId: foreignId, amount: '1.000', note: '' }),
      'La cuenta no existe.',
    );
  });

  it('takes no opening balance', async () => {
    const meeting = await openOpeningBalances(db, a.treasurerId, new Date('2027-01-03T20:00:00Z'));

    await refused(
      () =>
        saveOpeningBalances(db, a.treasurerId, {
          reconciliationId: meeting.id,
          date: '2026-12-27',
          balances: [{ fundId: offeringsId, accountId: foreignId, amount: '1.000' }],
        }),
      'La cuenta no existe.',
    );
  });

  it('takes no transfer of the count', async () => {
    const meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));

    await refused(
      () =>
        recordCountTransfer(db, a.treasurerId, {
          reconciliationId: meeting.id, kind: 'OFFERING', memberId: '', concept: '', amount: '1.000', accountId: foreignId,
        }),
      'Elija la cuenta a la que llegó.',
    );
  });
});
