import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  deleteEntry,
  editEntry,
  getLedger,
  getMinutes,
  getReconciliations,
  listFunds,
  noteCountedCash,
  noteRealMoney,
  openReconciliation,
  recordIncome,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const MEETING = new Date('2026-12-06T20:00:00Z');

let marked: Church;
let plain: Church;

beforeEach(async () => {
  await resetDatabase();
  marked = await makeChurch(db, 'Iglesia A');
  plain = await makeChurch(db, 'Iglesia B');
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

type Mark = 'loose_cash_of_id' | 'counted_transfer_of_id';

const generalOf = async (church: Church) => (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;

const income = async (church: Church, concept: string, amount: string, incomeClass: 'TITHE' | 'OFFERING', accountId: string) =>
  recordIncome(db, church.treasurerId, {
    date: '2026-11-30',
    concept,
    amount,
    fundId: await generalOf(church),
    incomeClass,
    accountId,
    anonymous: incomeClass === 'TITHE',
  });

const mark = (church: Church, column: Mark, entryId: string, reconciliationId: string) =>
  asApp({ churchId: church.churchId }, (client) => client.query(`UPDATE entries SET ${column} = $2 WHERE id = $1`, [entryId, reconciliationId]));

const marksOf = (church: Church, entryId: string) =>
  asApp({ churchId: church.churchId }, async (client) => {
    const { rows } = await client.query('SELECT loose_cash_of_id AS loose, counted_transfer_of_id AS transfer FROM entries WHERE id = $1', [entryId]);
    return rows[0];
  });

async function meetingWith(church: Church, withMarks: boolean) {
  const { id } = await openReconciliation(db, church.treasurerId, MEETING);
  const envelope = await income(church, '', '120.000', 'TITHE', church.cashId);
  const loose = await income(church, 'Ofrenda suelta', '300.000', 'OFFERING', church.cashId);
  const transfer = await income(church, '', '95.000', 'TITHE', church.nequiId);
  if (withMarks) {
    await mark(church, 'loose_cash_of_id', loose.id, id);
    await mark(church, 'counted_transfer_of_id', transfer.id, id);
  }
  return { id, envelope, loose, transfer };
}

const open = async (church: Church, userId = church.treasurerId) => (await getReconciliations(db, userId, MEETING)).open!;

const FROM_THE_CHURCH = new Set(['id', 'accountId', 'fundId', 'toFundId', 'lineItemId', 'ministryId', 'distributionLineId', 'recordedAt', 'openedAt', 'closedAt', 'userId', 'name']);
const comparable = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value, (key, one) => (FROM_THE_CHURCH.has(key) ? undefined : typeof one === 'bigint' ? `${one}` : one)));

const asEdit = (entry: { date: string; concept: string; fundId: string }, accountId: string) => ({
  date: entry.date,
  concept: entry.concept,
  amount: '90.000',
  fundId: entry.fundId,
  incomeClass: 'OFFERING',
  accountId,
  memberId: '',
  ministryId: '',
  lineItemId: '',
  relatedParty: false,
});

describe('the movements a count recorded before (issue 335)', () => {
  it('give the open reconciliation the same figures as the ones recorded in the book', async () => {
    for (const [church, withMarks] of [[marked, true], [plain, false]] as const) {
      const { id } = await meetingWith(church, withMarks);
      await noteCountedCash(db, church.treasurerId, { reconciliationId: id, amount: '430.000' });
    }

    const [before, now] = [await open(marked), await open(plain)];
    for (const figures of ['ledgerSummary', 'countedCash', 'summary', 'differences', 'distribution'] as const) {
      expect(comparable(before[figures]), figures).toEqual(comparable(now[figures]));
    }
    expect(before.ledgerSummary).toMatchObject({ cashOfferings: { count: 1, total: 30_000_000n }, digitalTithes: { count: 1, total: 9_500_000n } });
    expect(before.countedCash).toMatchObject({ envelopes: 12_000_000n, offerings: 30_000_000n, registered: 42_000_000n, difference: 1_000_000n });
    expect((await open(marked, marked.pastorId)).ledgerSummary).toEqual(before.ledgerSummary);
  });

  it('are read the same in the minutes', async () => {
    const minutes = [];
    for (const [church, withMarks] of [[marked, true], [plain, false]] as const) {
      const { id } = await meetingWith(church, withMarks);
      await noteCountedCash(db, church.treasurerId, { reconciliationId: id, amount: '420.000' });
      await noteRealMoney(db, church.treasurerId, { reconciliationId: id, accountId: church.cashId, amount: '400.000', note: 'Faltó un billete' });
      await closeReconciliation(db, church.treasurerId, { reconciliationId: id, attendeeIds: [church.treasurerId] });
      minutes.push((await getMinutes(db, church.treasurerId, id))!);
    }

    const [before, now] = minutes;
    for (const part of ['totals', 'countedCash', 'sheet', 'tithe', 'entryCount'] as const) {
      expect(comparable(before[part]), part).toEqual(comparable(now[part]));
    }
    expect(before.movements.map((line) => line.concept)).toEqual(expect.arrayContaining(['Ofrenda suelta', 'Diezmo anónimo']));
    expect(before.countedCash).toMatchObject({ status: 'SQUARE', registered: 42_000_000n });
  });

  it('are corrected in the book, and lose the mark only when they change of kind of account', async () => {
    const { id, loose, transfer } = await meetingWith(marked, true);

    await editEntry(db, marked.treasurerId, loose.id, asEdit(loose, marked.cashId));
    await editEntry(db, marked.treasurerId, transfer.id, asEdit(transfer, marked.nequiId));
    expect([await marksOf(marked, loose.id), await marksOf(marked, transfer.id)]).toEqual([
      { loose: id, transfer: null },
      { loose: null, transfer: id },
    ]);

    await editEntry(db, marked.treasurerId, loose.id, asEdit(loose, marked.nequiId));
    await editEntry(db, marked.treasurerId, transfer.id, asEdit(transfer, marked.cashId));
    expect([await marksOf(marked, loose.id), await marksOf(marked, transfer.id)]).toEqual(Array(2).fill({ loose: null, transfer: null }));
  });

  it('are deleted in the book while they are pending', async () => {
    const { loose, transfer } = await meetingWith(marked, true);

    await deleteEntry(db, marked.treasurerId, loose.id);
    await deleteEntry(db, marked.treasurerId, transfer.id);

    expect((await getLedger(db, marked.treasurerId)).rows).toHaveLength(1);
    expect((await open(marked)).ledgerSummary).toMatchObject({ offerings: { count: 0 }, tithes: { count: 1 } });
  });

  it('are not seen by another church, nor can they be marked to its reconciliation', async () => {
    await meetingWith(marked, true);
    const other = await openReconciliation(db, plain.treasurerId, MEETING);

    expect((await open(plain)).ledgerSummary).toMatchObject({ tithes: { count: 0 }, offerings: { count: 0 } });
    const loose = await income(marked, 'Otra', '1.000', 'OFFERING', marked.cashId);
    const transfer = await income(marked, 'Otra', '1.000', 'OFFERING', marked.nequiId);
    await expect(mark(marked, 'loose_cash_of_id', loose.id, other.id)).rejects.toThrow(/foreign key/);
    await expect(mark(marked, 'counted_transfer_of_id', transfer.id, other.id)).rejects.toThrow(/foreign key/);
  });
});

describe('the marks of the count (issue 335)', () => {
  it('are not written any more: neither recording in the book nor closing sets them', async () => {
    const { id } = await meetingWith(plain, false);
    await closeReconciliation(db, plain.treasurerId, { reconciliationId: id, attendeeIds: [plain.treasurerId] });

    const { rows } = await asApp({ churchId: plain.churchId }, (client) =>
      client.query('SELECT count(*)::int AS entries, count(loose_cash_of_id)::int AS loose, count(counted_transfer_of_id)::int AS transfers FROM entries'),
    );
    expect(rows).toEqual([{ entries: 4, loose: 0, transfers: 0 }]);
  });

  it('are still guarded by the database: each one in its kind of account', async () => {
    const { id, loose, transfer } = await meetingWith(marked, false);

    await expect(mark(marked, 'loose_cash_of_id', transfer.id, id)).rejects.toThrow('loose cash is in the account Efectivo');
    await expect(mark(marked, 'counted_transfer_of_id', loose.id, id)).rejects.toThrow('a transfer of the count is in a digital account');
  });
});
