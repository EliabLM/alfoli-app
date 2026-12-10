import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { addAccount, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createMember,
  editEntry,
  listFunds,
  listMinistries,
  noteRealMoney,
  openOpeningBalances,
  openReconciliation,
  recordAccountTransfer,
  recordCountTransfer,
  recordEnvelope,
  recordExpense,
  recordFundTransfer,
  recordIncome,
  recordLooseCash,
  reverseEntry,
  saveOpeningBalances,
} from './treasury';

// While the app still uses the channel, every new entry also keeps the account
// of its channel (issue #157): Efectivo for the cash, Nequi del tesorero for
// the transfers. The real money is kept on both sides too.

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let fund: (kind: string) => string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  const funds = await listFunds(db, a.treasurerId);
  fund = (kind) => funds.find((candidate) => candidate.kind === kind)!.id;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

/** The channels and accounts of the entries of a church, by concept. */
const accountsByConcept = ({ churchId }: Church) =>
  asApp({ churchId }, async (client) =>
    (await client.query(`
      SELECT e.concept, e.channel::text, source.name AS account, e.to_channel::text AS "toChannel", destination.name AS "toAccount"
      FROM entries e
      JOIN money_accounts source ON source.id = e.account_id
      LEFT JOIN money_accounts destination ON destination.id = e.to_account_id
      ORDER BY e.concept, e.recorded_at`)).rows,
  );

const accountId = async ({ churchId }: Church, name: string) =>
  asApp({ churchId }, async (client) => (await client.query('SELECT id FROM money_accounts WHERE name = $1', [name])).rows[0].id as string);

const income = (concept: string, accountId: string, kind = 'OFFERINGS') =>
  recordIncome(db, a.treasurerId, { date: '2026-12-04', concept, amount: '100.000', fundId: fund(kind), accountId });

describe('a new entry', () => {
  it('keeps the account of its channel, whichever way it is recorded', async () => {
    const memberId = (await createMember(db, a.treasurerId, { name: 'Familia Prueba Inventada', type: 'FAMILY' })).id;
    const ministryId = (await listMinistries(db, a.treasurerId)).find((ministry) => ministry.kind === 'ADMINISTRATION')!.id;

    const opening = await openOpeningBalances(db, a.treasurerId, new Date('2026-11-08T20:00:00Z'));
    await saveOpeningBalances(db, a.treasurerId, {
      reconciliationId: opening.id,
      date: '2026-10-31',
      balances: [
        { fundId: fund('TITHES'), accountId: a.cashId, amount: '500.000' },
        { fundId: fund('OFFERINGS'), accountId: a.nequiId, amount: '200.000' },
      ],
    });
    await noteRealMoney(db, a.treasurerId, { reconciliationId: opening.id, accountId: a.cashId, amount: '500.000', note: '' });
    await noteRealMoney(db, a.treasurerId, { reconciliationId: opening.id, accountId: a.nequiId, amount: '200.000', note: '' });
    await closeReconciliation(db, a.treasurerId, { reconciliationId: opening.id, attendeeIds: [a.treasurerId] });

    const reconciled = await income('Ingreso anulado', a.nequiId);
    await recordExpense(db, a.treasurerId, {
      date: '2026-12-04', concept: 'Gasto', amount: '10.000', fundId: fund('OFFERINGS'), accountId: a.nequiId,
      ministryId, lineItemId: '', relatedParty: false,
    });
    await recordAccountTransfer(db, a.treasurerId, {
      date: '2026-12-04', concept: 'Traslado entre medios', amount: '50.000', fundId: fund('TITHES'), fromAccountId: a.cashId, toAccountId: a.nequiId,
    });
    await recordFundTransfer(db, a.treasurerId, {
      date: '2026-12-04', concept: 'Traslado entre fondos', amount: '20.000', fromFundId: fund('OFFERINGS'), toFundId: fund('TITHE_OF_TITHES'), accountId: a.cashId,
    });
    const meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
    await recordEnvelope(db, a.treasurerId, { reconciliationId: meeting.id, memberId, amount: '120.000' });
    await recordCountTransfer(db, a.treasurerId, { reconciliationId: meeting.id, kind: 'OFFERING', memberId: '', concept: 'Ofrenda por Nequi', amount: '40.000', accountId: a.nequiId });
    await recordLooseCash(db, a.treasurerId, { reconciliationId: meeting.id, amount: '35.000', concept: 'Ofrenda suelta' });
    await closeReconciliation(db, a.treasurerId, { reconciliationId: meeting.id, attendeeIds: [a.treasurerId] });
    await reverseEntry(db, a.treasurerId, reconciled.id, { reason: 'Se registró dos veces' }, new Date('2026-12-08T15:00:00Z'));

    const rows = await accountsByConcept(a);
    expect(rows).toEqual(
      expect.arrayContaining([
        { concept: 'Gasto', channel: 'TRANSFER', account: 'Nequi del tesorero', toChannel: null, toAccount: null },
        { concept: 'Ingreso anulado', channel: 'TRANSFER', account: 'Nequi del tesorero', toChannel: null, toAccount: null },
        { concept: 'Ofrenda por Nequi', channel: 'TRANSFER', account: 'Nequi del tesorero', toChannel: null, toAccount: null },
        { concept: 'Ofrenda suelta', channel: 'CASH', account: 'Efectivo', toChannel: null, toAccount: null },
        { concept: 'Traslado entre fondos', channel: 'CASH', account: 'Efectivo', toChannel: null, toAccount: null },
        { concept: 'Traslado entre medios', channel: 'CASH', account: 'Efectivo', toChannel: 'TRANSFER', toAccount: 'Nequi del tesorero' },
      ]),
    );
    // The opening balances, the envelope, the transfer to the Diezmo de diezmos and the reversal too.
    expect(rows.length).toBeGreaterThanOrEqual(11);
    for (const row of rows) {
      expect(row.account).toBe(row.channel === 'CASH' ? 'Efectivo' : 'Nequi del tesorero');
      expect(row.toAccount).toBe(row.toChannel ? 'Nequi del tesorero' : null);
    }
  });

  it('moves to another account, and to its channel, when it is corrected', async () => {
    const ministryId = (await listMinistries(db, a.treasurerId)).find((ministry) => ministry.kind === 'ADMINISTRATION')!.id;
    const expense = { date: '2026-12-04', concept: 'Gasto', amount: '10.000', fundId: fund('OFFERINGS'), ministryId, lineItemId: '', relatedParty: false };
    const saved = await recordExpense(db, a.treasurerId, { ...expense, accountId: a.cashId });

    await editEntry(db, a.treasurerId, saved.id, { ...expense, accountId: a.nequiId });

    expect(await accountsByConcept(a)).toEqual([
      { concept: 'Gasto', channel: 'TRANSFER', account: 'Nequi del tesorero', toChannel: null, toAccount: null },
    ]);
  });

  it('gets the account of its channel when it is written straight in SQL with only the channel', async () => {
    await asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, channel, to_channel, recorded_by)
         VALUES ($1, $2, 'INCOME', '2026-12-06', 'Solo efectivo', 1000, $3, 'CASH', NULL, $4),
                ($5, $2, 'INCOME', '2026-12-06', 'Solo transferencia', 1000, $3, 'TRANSFER', NULL, $4),
                ($6, $2, 'CHANNEL_TRANSFER', '2026-12-06', 'Solo los medios', 1000, $3, 'CASH', 'TRANSFER', $4)`,
        [randomUUID(), a.churchId, fund('OFFERINGS'), a.treasurerId, randomUUID(), randomUUID()],
      ),
    );

    expect(await accountsByConcept(a)).toEqual([
      { concept: 'Solo efectivo', channel: 'CASH', account: 'Efectivo', toChannel: null, toAccount: null },
      { concept: 'Solo los medios', channel: 'CASH', account: 'Efectivo', toChannel: 'TRANSFER', toAccount: 'Nequi del tesorero' },
      { concept: 'Solo transferencia', channel: 'TRANSFER', account: 'Nequi del tesorero', toChannel: null, toAccount: null },
    ]);
  });

  it('follows its channel when a writer changes only the channel, and keeps an account changed with it', async () => {
    const cash = await income('Cambia de medio', a.cashId);
    const moved = await recordAccountTransfer(db, a.treasurerId, {
      date: '2026-12-04', concept: 'Cambia el destino', amount: '1.000', fundId: fund('OFFERINGS'), fromAccountId: a.nequiId, toAccountId: a.cashId,
    });
    const update = (sql: string, id: string) => asApp({ churchId: a.churchId }, (client) => client.query(sql, [id]));

    await update(`UPDATE entries SET channel = 'TRANSFER' WHERE id = $1`, cash.id);
    await update(`UPDATE entries SET channel = 'CASH', to_channel = 'TRANSFER' WHERE id = $1`, moved.id);

    expect(await accountsByConcept(a)).toEqual([
      { concept: 'Cambia de medio', channel: 'TRANSFER', account: 'Nequi del tesorero', toChannel: null, toAccount: null },
      { concept: 'Cambia el destino', channel: 'CASH', account: 'Efectivo', toChannel: 'TRANSFER', toAccount: 'Nequi del tesorero' },
    ]);
    // Changed together, the account written is kept (and checked).
    await update(`UPDATE entries SET channel = 'CASH', account_id = '${a.cashId}' WHERE id = $1`, cash.id);
    expect((await accountsByConcept(a))[0]).toMatchObject({ channel: 'CASH', account: 'Efectivo' });
    // An account changed without its channel does not match.
    await expect(update(`UPDATE entries SET account_id = '${a.nequiId}' WHERE id = $1`, cash.id)).rejects.toThrow(
      'does not match its channel',
    );
  });

  it('is refused by the database with an account that does not match its channel, or of another church', async () => {
    const insert = async (channel: string, account: string) =>
      asApp({ churchId: a.churchId }, (client) =>
        client.query(
          `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, channel, account_id, recorded_by)
           VALUES ($1, $2, 'INCOME', '2026-12-06', 'Directo', 1000, $3, $4::"Channel", $5, $6)`,
          [randomUUID(), a.churchId, fund('OFFERINGS'), channel, account, a.treasurerId],
        ),
      );

    await expect(insert('CASH', await accountId(a, 'Nequi del tesorero'))).rejects.toThrow('does not match its channel');
    await expect(insert('TRANSFER', await accountId(a, 'Efectivo'))).rejects.toThrow('does not match its channel');
    await expect(insert('CASH', await accountId(b, 'Efectivo'))).rejects.toThrow(/foreign key|does not match/);
    expect(await accountsByConcept(a)).toEqual([]);
  });
});

describe('the real money', () => {
  const realMoney = ({ churchId }: Church) =>
    asApp({ churchId }, async (client) =>
      (await client.query(`
        SELECT a.name AS account, m.amount::text, m.note
        FROM reconciliation_real_money m JOIN money_accounts a ON a.id = m.account_id
        ORDER BY a.name`)).rows,
    );
  const note = (reconciliationId: string, accountId: string, amount: string, text = '') =>
    noteRealMoney(db, a.treasurerId, { reconciliationId, accountId, amount, note: text });
  /** The columns by channel, which stay written until the channel goes (issue 161). */
  const columns = ({ churchId }: Church) =>
    asApp({ churchId }, async (client) =>
      (await client.query(`
        SELECT real_cash::text AS cash, cash_note AS "cashNote", real_transfer::text AS transfer, transfer_note AS "transferNote"
        FROM reconciliations`)).rows,
    );

  it('is kept by account and corrected there; Efectivo and Nequi del tesorero also in their columns', async () => {
    const meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));

    const pastorNequi = await addAccount(a, 'Nequi del pastor');
    await note(meeting.id, a.cashId, '480.000', 'Falta un recibo');
    await note(meeting.id, a.nequiId, '200.000');
    await note(meeting.id, pastorNequi, '70.000');
    await note(meeting.id, a.cashId, '500.000');

    expect(await realMoney(a)).toEqual([
      { account: 'Efectivo', amount: '500000.00', note: null },
      { account: 'Nequi del pastor', amount: '70000.00', note: null },
      { account: 'Nequi del tesorero', amount: '200000.00', note: null },
    ]);
    expect(await columns(a)).toEqual([{ cash: '500000.00', cashNote: null, transfer: '200000.00', transferNote: null }]);
    expect(await realMoney(b)).toEqual([]);
  });

  it('does not change once its reconciliation is closed, and another church does not see it', async () => {
    const meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
    await note(meeting.id, a.cashId, '480.000');
    await closeReconciliation(db, a.treasurerId, { reconciliationId: meeting.id, attendeeIds: [a.treasurerId] });

    await expect(
      asApp({ churchId: a.churchId }, (client) => client.query(`UPDATE reconciliation_real_money SET amount = 1`)),
    ).rejects.toThrow('is closed');
    await expect(
      asApp({ churchId: a.churchId }, (client) => client.query(`DELETE FROM reconciliation_real_money`)),
    ).rejects.toThrow('is closed');
    const seenByB = await asApp({ churchId: b.churchId }, async (client) =>
      (await client.query('SELECT count(*)::int AS total FROM reconciliation_real_money')).rows[0].total,
    );
    expect(seenByB).toBe(0);
  });
});
