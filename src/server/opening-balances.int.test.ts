import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { addAccount, auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  deleteEntry,
  editEntry,
  getLedger,
  getMinutes,
  getReconciliations,
  listAuditLog,
  listFunds,
  noteRealMoney,
  openOpeningBalances,
  openReconciliation,
  recordIncome,
  reverseEntry,
  saveOpeningBalances,
  TreasuryError,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const NOW = new Date('2027-01-03T20:00:00Z');

let a: Church;
let b: Church;
let tithesId: string;
let offeringsId: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  const funds = await listFunds(db, a.treasurerId);
  tithesId = funds.find((fund) => fund.kind === 'GENERAL')!.id;
  offeringsId = funds.find((fund) => fund.kind === 'GENERAL')!.id;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const open = (userId = a.treasurerId) => openOpeningBalances(db, userId, NOW);
const line = (fundId: string, accountId: string, amount: string) => ({ fundId, accountId, amount });
const save = (reconciliationId: string, balances: ReturnType<typeof line>[], userId = a.treasurerId) =>
  saveOpeningBalances(db, userId, { reconciliationId, date: '2026-12-27', balances });
const note = (reconciliationId: string, accountId: string, amount: string, text = '') =>
  noteRealMoney(db, a.treasurerId, { reconciliationId, accountId, amount, note: text });
const close = (reconciliationId: string) =>
  closeReconciliation(db, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });

/** Loads two balances, notes the real money with a difference and closes. */
async function closedOpening() {
  const meeting = await open();
  await save(meeting.id, [line(tithesId, a.cashId, '500.000'), line(offeringsId, a.nequiId, '200.000')]);
  await note(meeting.id, a.cashId, '480.000', 'Faltan dos billetes');
  await note(meeting.id, a.nequiId, '200.000');
  await close(meeting.id);
  return meeting;
}

describe('opening balances', () => {
  it('are loaded by fund and account, also in two digital accounts of the same fund', async () => {
    const pastorNequi = await addAccount(a, 'Nequi del pastor');
    const meeting = await open();

    await save(meeting.id, [line(tithesId, a.cashId, '500.000'), line(tithesId, a.nequiId, '200.000'), line(tithesId, pastorNequi, '80.000')]);

    expect((await getReconciliations(db, a.treasurerId)).open!.openingSheet).toMatchObject({
      accounts: [{ name: 'Efectivo' }, { name: 'Nequi del tesorero' }, { name: 'Nequi del pastor' }],
      totals: { byAccount: { [a.cashId]: 50_000_000n, [a.nequiId]: 20_000_000n, [pastorNequi]: 8_000_000n }, total: 78_000_000n },
    });
    expect((await getLedger(db, a.treasurerId)).byAccount.map((account) => [account.name, account.balance])).toEqual([
      ['Efectivo', 50_000_000n],
      ['Nequi del tesorero', 20_000_000n],
      ['Nequi del pastor', 8_000_000n],
    ]);
  });

  it('are loaded in the first reconciliation, by fund and account, and compared with the real money', async () => {
    expect((await getReconciliations(db, a.treasurerId)).canLoadOpening).toBe(true);
    const meeting = await open();
    await save(meeting.id, [line(tithesId, a.cashId, '500.000'), line(offeringsId, a.nequiId, '200.000')]);
    await note(meeting.id, a.cashId, '480.000');

    const current = (await getReconciliations(db, a.treasurerId)).open!;
    expect(current).toMatchObject({ opening: true, fortnight: '2026-12-31', meetingDate: '2027-01-03' });
    expect(current.openingSheet).toMatchObject({
      date: '2026-12-27',
      totals: { byAccount: { [a.cashId]: 50_000_000n, [a.nequiId]: 20_000_000n }, total: 70_000_000n },
    });
    expect(current.differences[0]).toMatchObject({ expected: 50_000_000n, difference: -2_000_000n });
    const book = await getLedger(db, a.treasurerId);
    expect(book.total).toBe(70_000_000n);
    expect(book.rows.map((row) => [row.type, row.date, row.reconciled])).toEqual([
      ['OPENING_BALANCE', '2026-12-27', false],
      ['OPENING_BALANCE', '2026-12-27', false],
    ]);
  });

  it('are corrected by saving again, and each change goes to the audit log', async () => {
    const meeting = await open();
    await save(meeting.id, [line(tithesId, a.cashId, '500.000'), line(offeringsId, a.nequiId, '200.000')]);
    await save(meeting.id, [line(tithesId, a.cashId, '550.000'), line(offeringsId, a.nequiId, '')]);
    // Nothing changed: nothing is logged.
    await save(meeting.id, [line(tithesId, a.cashId, '550.000')]);

    expect((await getLedger(db, a.treasurerId)).total).toBe(55_000_000n);
    const log = (await auditLog(a.churchId)).map((entry) => entry.action).sort();
    expect(log).toEqual(['entry.created', 'entry.created', 'entry.deleted', 'entry.updated', 'reconciliation.opened']);
  });

  it('are all or nothing: a bad line leaves the book and the log as they were', async () => {
    const meeting = await open();

    await expect(save(meeting.id, [line(tithesId, a.cashId, '500.000'), line(randomUUID(), a.cashId, '1')])).rejects.toThrow(TreasuryError);

    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
    expect((await auditLog(a.churchId)).map((entry) => entry.action)).toEqual(['reconciliation.opened']);
  });

  it('take the fortnight of the date of the balances when they close, and the skipped ones count from it', async () => {
    const meeting = await open();
    await saveOpeningBalances(db, a.treasurerId, {
      reconciliationId: meeting.id,
      date: '2026-11-10',
      balances: [line(tithesId, a.cashId, '500.000')],
    });
    await note(meeting.id, a.cashId, '500.000');
    await note(meeting.id, a.nequiId, '0');
    await close(meeting.id);

    const { closed, skipped } = await getReconciliations(db, a.treasurerId, NOW);
    expect(closed[0]).toMatchObject({ opening: true, fortnight: '2026-10-31', meetingDate: '2027-01-03' });
    expect(skipped).toEqual(['2026-11-15', '2026-11-30', '2026-12-15']);
    const logged = (await auditLog(a.churchId)).find((entry) => entry.action === 'reconciliation.closed')!;
    expect(logged.after).toMatchObject({ fortnight: '2026-10-31', balancesDate: '2026-11-10' });
  });

  it('are told in the audit log by their date and not by a fortnight, each church with its own', async () => {
    const load = async (userId: string, date: string) => {
      const meeting = await open(userId);
      const fundId = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!.id;
      await saveOpeningBalances(db, userId, { reconciliationId: meeting.id, date, balances: [line(fundId, userId === a.treasurerId ? a.cashId : b.cashId, '1')] });
    };
    const openedBy = async (userId: string) =>
      (await listAuditLog(db, userId)).rows.find((row) => row.action === 'reconciliation.opened')!.changes;
    await load(a.treasurerId, '2026-11-10');
    await load(b.treasurerId, '2026-12-20');

    for (const [userId, date] of [
      [a.treasurerId, '10-nov-2026'],
      [a.pastorId, '10-nov-2026'],
      [b.treasurerId, '20-dic-2026'],
    ]) {
      const changes = await openedBy(userId);
      expect(changes).toContainEqual({ field: 'Fecha de los saldos', before: null, after: date });
      expect(changes.map((change) => change.field)).not.toContain('Quincena');
    }
  });

  it('close as the first reconciliation, with the difference and its note, and nothing changes them', async () => {
    const meeting = await closedOpening();

    const { closed, canLoadOpening, open: current } = await getReconciliations(db, a.treasurerId);
    expect(current).toBeNull();
    expect(canLoadOpening).toBe(false);
    expect(closed).toHaveLength(1);
    expect(closed[0]).toMatchObject({ opening: true, entryCount: 2, titheTransfer: 0n });
    expect(closed[0].differences[0]).toMatchObject({ difference: -2_000_000n, note: 'Faltan dos billetes' });

    const [entry] = (await getLedger(db, a.treasurerId)).rows;
    expect(entry.reconciled).toBe(true);
    await expect(save(meeting.id, [line(tithesId, a.cashId, '1')])).rejects.toThrow('ya está cerrada');
    await expect(deleteEntry(db, a.treasurerId, entry.id)).rejects.toThrow('conciliado');
    await expect(
      editEntry(db, a.treasurerId, entry.id, {
        date: '2026-12-27',
        concept: 'Otro',
        amount: '1',
        fundId: tithesId,
        accountId: a.cashId,
        ministryId: '',
        lineItemId: '',
        relatedParty: false,
      }),
    ).rejects.toThrow('conciliado');
    await expect(open()).rejects.toThrow('ya no se pueden cargar');
    // A mistake is undone as any reconciled entry: with its reversal.
    await expect(reverseEntry(db, a.treasurerId, entry.id, { reason: 'Se anotó de más' })).resolves.toMatchObject({ type: 'REVERSAL' });
  });

  it('show in the minutes as balances, not as income nor as late', async () => {
    const meeting = await closedOpening();

    const minutes = (await getMinutes(db, a.pastorId, meeting.id))!;
    expect(minutes.opening).toBe(true);
    expect(minutes.totals.total).toEqual({ income: 0n, expense: 0n, balance: 70_000_000n });
    expect(minutes.movements.map((row) => row.earlier)).toEqual([false, false]);
  });

  it('read in the minutes by account, without control nor distribution, with the same total as before (ticket #177)', async () => {
    const meeting = await closedOpening();

    const { sheet, totals } = (await getMinutes(db, a.pastorId, meeting.id))!;

    expect(sheet.control).toBeNull();
    expect(sheet.blocks.map((block) => block.kind)).toEqual(['OPENING']);
    const [opened] = sheet.blocks;
    expect(opened.subtotal).toBe(totals.total.balance);
    expect(opened.byAccount.map((account) => [account.name, account.amount])).toEqual(
      totals.byAccount.map((account) => [account.name, account.balance]),
    );
    expect(opened.byAccount[0].check).toMatchObject({ difference: -2_000_000n, note: 'Faltan dos billetes' });
    expect(opened.byAccount[1].check).toBeUndefined();
  });

  it('take the pending tithes without moving their tithe of tithes: all of it stays in the General (issue 228)', async () => {
    await recordIncome(db, a.treasurerId, {
      date: '2027-01-02',
      concept: '',
      amount: '1.000.000',
      fundId: tithesId,
      incomeClass: 'TITHE',
      accountId: a.cashId,
      anonymous: true,
    });
    const meeting = await open();
    await save(meeting.id, [line(tithesId, a.cashId, '500.000')]);
    await note(meeting.id, a.cashId, '1.500.000');
    await note(meeting.id, a.nequiId, '0');
    await close(meeting.id);

    expect((await getReconciliations(db, a.treasurerId)).closed[0]).toMatchObject({ opening: true, entryCount: 2, titheTransfer: 0n });
    const book = await getLedger(db, a.treasurerId);
    expect(book.rows.filter((row) => row.type === 'FUND_TRANSFER')).toEqual([]);
    // The 10 % ($100.000) did not leave the General.
    expect(book.total).toBe(150_000_000n);

    // Nor does the next meeting propose it: it only looks at its own tithes.
    await openReconciliation(db, a.treasurerId, new Date('2027-01-17T20:00:00Z'));
    expect((await getReconciliations(db, a.treasurerId)).open!.distribution).toMatchObject({ tithes: 0n, titheProposal: 0n });
  });

  it('ask for the real money before closing', async () => {
    const meeting = await open();
    await save(meeting.id, [line(tithesId, a.cashId, '500.000')]);

    await expect(close(meeting.id)).rejects.toThrow('anote la plata real');
    expect((await getReconciliations(db, a.treasurerId)).open).not.toBeNull();
  });

  it('are not offered once the church has held a reconciliation', async () => {
    await openReconciliation(db, a.treasurerId, NOW);

    expect((await getReconciliations(db, a.treasurerId)).canLoadOpening).toBe(false);
    await expect(open()).rejects.toThrow('ya no se pueden cargar');
  });

  it('are read by the pastor and written only by the treasurer', async () => {
    const meeting = await open();
    await save(meeting.id, [line(tithesId, a.cashId, '500.000')]);

    expect((await getReconciliations(db, a.pastorId)).open!.openingSheet!.totals.total).toBe(50_000_000n);
    await expect(save(meeting.id, [line(tithesId, a.cashId, '1')], a.pastorId)).rejects.toThrow('Solo el tesorero');
    await expect(open(a.pastorId)).rejects.toThrow('Solo el tesorero');
  });
});

describe('opening balances between churches', () => {
  it('one church does not see, correct or fill those of another', async () => {
    const meeting = await open();
    await save(meeting.id, [line(tithesId, a.cashId, '500.000')]);

    const other = await getReconciliations(db, b.treasurerId);
    expect(other).toMatchObject({ open: null, closed: [], canLoadOpening: true });
    expect((await getLedger(db, b.treasurerId)).rows).toEqual([]);
    await expect(save(meeting.id, [], b.treasurerId)).rejects.toThrow(TreasuryError);

    // Its own opening reconciliation takes no fund of church A.
    const theirs = await open(b.treasurerId);
    await expect(save(theirs.id, [line(tithesId, b.cashId, '1')], b.treasurerId)).rejects.toThrow('El fondo no existe.');
    const theirTithes = (await listFunds(db, b.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
    await expect(save(theirs.id, [line(theirTithes, a.cashId, '1')], b.treasurerId)).rejects.toThrow('La cuenta no existe.');
    expect((await getLedger(db, a.treasurerId)).total).toBe(50_000_000n);
  });
});

describe('the database, even without the service', () => {
  const insert = (fundId: string, accountId = a.cashId) =>
    asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, account_id, recorded_by)
         VALUES ($1, $2, 'OPENING_BALANCE', '2026-12-27', 'Saldo inicial', 1000, $3, $4, $5)`,
        [randomUUID(), a.churchId, fundId, accountId, a.treasurerId],
      ),
    );

  it('takes an opening balance only while the opening reconciliation is open', async () => {
    await expect(insert(tithesId)).rejects.toThrow('opening reconciliation');
    await closedOpening();
    await expect(insert(tithesId, a.nequiId)).rejects.toThrow('opening reconciliation');
  });

  it('keeps one balance per fund and account', async () => {
    const meeting = await open();
    await save(meeting.id, [line(tithesId, a.cashId, '500.000')]);

    await expect(insert(tithesId)).rejects.toThrow('entries_one_opening_balance_per_account');
  });

  it('has no opening reconciliation after another one', async () => {
    const meeting = await openReconciliation(db, a.treasurerId, NOW);
    await close(meeting.id);

    await expect(
      asApp({ churchId: a.churchId }, (client) =>
        client.query(
          `INSERT INTO reconciliations (id, church_id, fortnight, meeting_date, opened_by, opening)
           VALUES ($1, $2, '2026-12-31', '2027-01-03', $3, true)`,
          [randomUUID(), a.churchId, a.treasurerId],
        ),
      ),
    ).rejects.toThrow('first reconciliation');
  });
});
