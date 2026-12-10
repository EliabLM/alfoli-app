import { readFile } from 'node:fs/promises';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { addAccount, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createMember,
  getLedger,
  getMinutes,
  getReconciliations,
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

// The migration that ties every entry, opening balance, reversal and real
// money to the account of its channel (issue #157): Efectivo for the cash,
// Nequi del tesorero for the transfers. Nothing the treasurer or the pastors
// see changes, not even in the minutes already closed.

const migration = (name: string) => readFile(`prisma/migrations/${name}/migration.sql`, 'utf8');

/** This migration, then the later ones that replace its functions, as `prisma migrate deploy` leaves them. */
const migrate = async () => {
  await ownerPool.query(await migration('20261210100000_entry_accounts'));
  await ownerPool.query(await migration('20261211000000_account_follows_channel'));
  await ownerPool.query(await migration('20261212000000_opening_balance_per_account'));
};

/**
 * The tables as they were before the migration: the entries had only their
 * channel and the real money lived in the reconciliation. Dropping columns
 * fires no trigger, so the reconciled entries stay as they were.
 */
const withoutEntryAccounts = () =>
  ownerPool.query(`
    DROP TABLE IF EXISTS reconciliation_real_money;
    ALTER TABLE entries DROP COLUMN IF EXISTS to_account_id CASCADE, DROP COLUMN IF EXISTS account_id CASCADE;
  `);

const db = createDb(process.env.DATABASE_URL_APP!);

const ACCOUNT_OF: Record<string, string> = { CASH: 'Efectivo', TRANSFER: 'Nequi del tesorero' };

let a: Church;
let b: Church;

/** What each entry adds to a fund and a place (channel or account): a reversal is its original backwards. */
const balances = (place: 'channel' | 'account') => {
  const [from, to] =
    place === 'channel' ? ['e.channel::text', 'e.to_channel::text'] : ['source.name', 'destination.name'];
  return `
    WITH moves AS (
      SELECT e.fund_id, e.to_fund_id, ${from} AS origin, ${to} AS destination,
             COALESCE(original.type, e.type)::text AS type,
             CASE WHEN e.type = 'REVERSAL' THEN -e.amount ELSE e.amount END AS amount
      FROM entries e
      LEFT JOIN entries original ON original.id = e.reverses_id
      ${place === 'account' ? 'JOIN money_accounts source ON source.id = e.account_id LEFT JOIN money_accounts destination ON destination.id = e.to_account_id' : ''}
    ),
    effects AS (
      SELECT fund_id, origin AS place, CASE WHEN type IN ('INCOME', 'OPENING_BALANCE') THEN amount ELSE -amount END AS amount FROM moves
      UNION ALL SELECT to_fund_id, origin, amount FROM moves WHERE type = 'FUND_TRANSFER'
      UNION ALL SELECT fund_id, destination, amount FROM moves WHERE type = 'CHANNEL_TRANSFER'
    )
    SELECT f.name AS fund, place, sum(amount)::text AS balance
    FROM effects JOIN funds f ON f.id = effects.fund_id
    GROUP BY f.name, place
    ORDER BY f.name, place`;
};

async function balancesBy({ churchId }: Church, place: 'channel' | 'account') {
  return asApp({ churchId }, async (client) => (await client.query(balances(place))).rows);
}

/** Everything the treasurer can read of the church: the ledger, the reconciliations and each minutes. */
async function whatIsSeen({ treasurerId }: Church) {
  const reconciliations = await getReconciliations(db, treasurerId, new Date('2026-12-09T20:00:00Z'));
  const minutes = await Promise.all(reconciliations.closed.map(({ id }) => getMinutes(db, treasurerId, id)));
  return { ledger: await getLedger(db, treasurerId), reconciliations, minutes };
}

/**
 * A church with the whole life of the book: opening balances in both channels,
 * pending entries of every type, a count, a closed reconciliation with its
 * real money and notes, and a reversal of an entry it took.
 */
async function churchWithHistory(church: Church): Promise<void> {
  const { treasurerId: userId, pastorId, cashId, nequiId } = church;
  const funds = await listFunds(db, userId);
  const fund = (kind: string) => funds.find((candidate) => candidate.kind === kind)!.id;
  const ministryId = (await listMinistries(db, userId)).find((ministry) => ministry.kind === 'ADMINISTRATION')!.id;
  const memberId = (await createMember(db, userId, { name: 'Familia Prueba Inventada', type: 'FAMILY' })).id;

  const opening = await openOpeningBalances(db, userId, new Date('2026-11-08T20:00:00Z'));
  await saveOpeningBalances(db, userId, {
    reconciliationId: opening.id,
    date: '2026-10-31',
    balances: [
      { fundId: fund('TITHES'), accountId: cashId, amount: '500.000' },
      { fundId: fund('OFFERINGS'), accountId: nequiId, amount: '200.000' },
    ],
  });
  await noteRealMoney(db, userId, { reconciliationId: opening.id, accountId: cashId, amount: '500.000', note: '' });
  await noteRealMoney(db, userId, { reconciliationId: opening.id, accountId: nequiId, amount: '200.000', note: 'Extracto de Nequi' });
  await closeReconciliation(db, userId, { reconciliationId: opening.id, attendeeIds: [userId, pastorId] });

  await recordIncome(db, userId, { date: '2026-11-12', concept: 'Diezmo', amount: '150.000', fundId: fund('TITHES'), accountId: nequiId, memberId });
  await recordIncome(db, userId, { date: '2026-11-13', concept: 'Ofrenda', amount: '80.000', fundId: fund('OFFERINGS'), accountId: cashId });
  const expense = await recordExpense(db, userId, {
    date: '2026-11-14', concept: 'Aseo', amount: '30.000', fundId: fund('OFFERINGS'), accountId: cashId,
    ministryId, lineItemId: '', relatedParty: false,
  });
  const moved = await recordAccountTransfer(db, userId, {
    date: '2026-11-15', concept: 'Consignación', amount: '50.000', fundId: fund('TITHES'), fromAccountId: cashId, toAccountId: nequiId,
  });
  await recordFundTransfer(db, userId, {
    date: '2026-11-16', concept: 'Traslado', amount: '20.000', fromFundId: fund('OFFERINGS'), toFundId: fund('TITHE_OF_TITHES'), accountId: nequiId,
  });

  const meeting = await openReconciliation(db, userId, new Date('2026-11-22T20:00:00Z'));
  await recordEnvelope(db, userId, { reconciliationId: meeting.id, memberId, amount: '120.000' });
  await recordCountTransfer(db, userId, { reconciliationId: meeting.id, kind: 'OFFERING', memberId: '', concept: 'Ofrenda por Nequi', amount: '40.000', accountId: nequiId });
  await recordLooseCash(db, userId, { reconciliationId: meeting.id, amount: '35.000', concept: 'Ofrenda suelta' });
  await noteRealMoney(db, userId, { reconciliationId: meeting.id, accountId: cashId, amount: '600.000', note: 'Faltan unos billetes' });
  await noteRealMoney(db, userId, { reconciliationId: meeting.id, accountId: nequiId, amount: '470.000', note: '' });
  await closeReconciliation(db, userId, { reconciliationId: meeting.id, attendeeIds: [userId] });

  await reverseEntry(db, userId, moved.id, { reason: 'Se consignó en otra fecha' }, new Date('2026-11-25T15:00:00Z'));
  await reverseEntry(db, userId, expense.id, { reason: 'Gasto repetido' }, new Date('2026-11-25T15:00:00Z'));
}

/**
 * What each closed minutes said before the accounts, added up by channel
 * straight from the old columns: the balance at its closing, what it took in
 * and out, the real money and the note.
 */
const minutesByChannel = ({ churchId }: Church) =>
  asApp({ churchId }, async (client) =>
    (await client.query(`
      WITH moves AS (
        SELECT r.id AS reconciliation_id, e.reconciliation_id = r.id AS taken, e.channel::text AS origin, e.to_channel::text AS destination,
               COALESCE(original.type, e.type)::text AS type,
               CASE WHEN e.type = 'REVERSAL' THEN -e.amount ELSE e.amount END AS amount
        FROM reconciliations r
        JOIN reconciliations until ON until.status = 'CLOSED' AND until.closed_at <= r.closed_at
        JOIN entries e ON e.reconciliation_id = until.id
        LEFT JOIN entries original ON original.id = e.reverses_id
        WHERE r.status = 'CLOSED'
      ),
      effects AS (
        SELECT reconciliation_id, origin AS channel, CASE WHEN type IN ('INCOME', 'OPENING_BALANCE') THEN amount ELSE -amount END AS amount,
               CASE WHEN taken AND type = 'INCOME' THEN amount ELSE 0 END AS income,
               CASE WHEN taken AND type = 'EXPENSE' THEN amount ELSE 0 END AS expense
        FROM moves WHERE type <> 'FUND_TRANSFER'
        UNION ALL SELECT reconciliation_id, destination, amount, 0, 0 FROM moves WHERE type = 'CHANNEL_TRANSFER'
      )
      SELECT r.id, c.channel, COALESCE(sum(e.amount), 0)::numeric(14, 2)::text AS balance,
             COALESCE(sum(e.income), 0)::numeric(14, 2)::text AS income, COALESCE(sum(e.expense), 0)::numeric(14, 2)::text AS expense,
             (CASE c.channel WHEN 'CASH' THEN r.real_cash ELSE r.real_transfer END)::text AS real,
             CASE c.channel WHEN 'CASH' THEN r.cash_note ELSE r.transfer_note END AS note
      FROM reconciliations r
      CROSS JOIN (VALUES ('CASH'), ('TRANSFER')) AS c(channel)
      LEFT JOIN effects e ON e.reconciliation_id = r.id AND e.channel = c.channel
      WHERE r.status = 'CLOSED'
      GROUP BY r.id, c.channel
      ORDER BY r.meeting_date, c.channel`)).rows,
  );

const cents = (amount: string | null) => (amount === null ? null : BigInt(amount.replace('.', '')));

/** The account of each entry next to its channel, as the app role sees them. */
const entryAccounts = ({ churchId }: Church) =>
  asApp({ churchId }, async (client) =>
    (await client.query(`
      SELECT DISTINCT e.type::text, e.channel::text, source.name AS account, e.to_channel::text AS "toChannel", destination.name AS "toAccount"
      FROM entries e
      JOIN money_accounts source ON source.id = e.account_id
      LEFT JOIN money_accounts destination ON destination.id = e.to_account_id
      ORDER BY 1, 2, 4`)).rows,
  );

const realMoney = ({ churchId }: Church) =>
  asApp({ churchId }, async (client) =>
    (await client.query(`
      SELECT r.meeting_date::text AS meeting, a.name AS account, m.amount::text, m.note
      FROM reconciliation_real_money m
      JOIN reconciliations r ON r.id = m.reconciliation_id
      JOIN money_accounts a ON a.id = m.account_id
      ORDER BY 1, 2`)).rows,
  );

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  await churchWithHistory(a);
  await churchWithHistory(b);
});

afterAll(async () => {
  // Whatever happened in a test, the tables are left as the migrations leave them.
  await migrate().catch(() => undefined);
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

describe('the migration of the entries to the accounts', () => {
  it('leaves the ledger, the reconciliations and the minutes as they were', async () => {
    // Read while the app keeps the accounts: without them the service no longer reads the book.
    const before = await whatIsSeen(a);
    await withoutEntryAccounts();

    await migrate();

    const after = await whatIsSeen(a);
    expect(after.minutes).toHaveLength(2);
    expect(after).toEqual(before);
  });

  it('shows in each closed minutes, by account, the figures it showed by channel, also with an account created later', async () => {
    const before = await minutesByChannel(a);
    await withoutEntryAccounts();
    await migrate();
    await addAccount(a, 'Nequi del pastor');

    expect(before).toHaveLength(4);
    for (const id of new Set(before.map((row) => row.id as string))) {
      const minutes = (await getMinutes(db, a.treasurerId, id))!;
      const rows = before.filter((row) => row.id === id);
      expect(minutes.differences.map((line) => line)).toMatchObject(
        rows.map((row) => ({ name: ACCOUNT_OF[row.channel], expected: cents(row.balance), real: cents(row.real), note: row.note })),
      );
      expect(minutes.differences).toHaveLength(2);
      expect(minutes.totals.byAccount.map((line) => line)).toMatchObject(
        rows.map((row) => ({ name: ACCOUNT_OF[row.channel], balance: cents(row.balance), income: cents(row.income), expense: cents(row.expense) })),
      );
    }
  });

  it('gives the balance of each fund and channel to the account of the channel', async () => {
    await withoutEntryAccounts();
    const byChannel = await balancesBy(a, 'channel');

    await migrate();

    expect(await balancesBy(a, 'channel')).toEqual(byChannel);
    expect(await balancesBy(a, 'account')).toEqual(
      byChannel.map(({ place, ...row }) => ({ ...row, place: ACCOUNT_OF[place] })),
    );
  });

  it('puts every entry, opening balance and reversal in the account of its channel, reconciled or not', async () => {
    await withoutEntryAccounts();

    await migrate();

    const rows = await entryAccounts(a);
    expect(rows.map((row) => row.type)).toEqual(
      expect.arrayContaining(['OPENING_BALANCE', 'INCOME', 'EXPENSE', 'CHANNEL_TRANSFER', 'FUND_TRANSFER', 'REVERSAL']),
    );
    for (const row of rows) {
      expect(row.account).toBe(ACCOUNT_OF[row.channel]);
      expect(row.toAccount).toBe(row.toChannel ? ACCOUNT_OF[row.toChannel] : null);
    }
    // Each church gets its own accounts.
    expect(await entryAccounts(b)).toEqual(rows);
  });

  it('copies the real money and the notes of every reconciliation to its accounts', async () => {
    await withoutEntryAccounts();

    await migrate();

    expect(await realMoney(a)).toEqual([
      { meeting: '2026-11-08', account: 'Efectivo', amount: '500000.00', note: null },
      { meeting: '2026-11-08', account: 'Nequi del tesorero', amount: '200000.00', note: 'Extracto de Nequi' },
      { meeting: '2026-11-22', account: 'Efectivo', amount: '600000.00', note: 'Faltan unos billetes' },
      { meeting: '2026-11-22', account: 'Nequi del tesorero', amount: '470000.00', note: null },
    ]);
  });

  it('leaves in each closed minutes, account by account, the same real money and notes the reconciliation kept', async () => {
    await withoutEntryAccounts();

    await migrate();

    for (const church of [a, b]) {
      const { kept, byAccount } = await asApp({ churchId: church.churchId }, async (client) => ({
        kept: (await client.query(`
          SELECT id, real_cash::text AS "realCash", cash_note AS "cashNote", real_transfer::text AS "realTransfer", transfer_note AS "transferNote"
          FROM reconciliations WHERE status = 'CLOSED' ORDER BY meeting_date`)).rows,
        byAccount: (await client.query(`
          SELECT m.reconciliation_id AS id, a.kind::text, m.amount::text, m.note
          FROM reconciliation_real_money m JOIN money_accounts a ON a.id = m.account_id`)).rows,
      }));
      expect(kept).toHaveLength(2);
      for (const reconciliation of kept) {
        const of = (kind: string) => byAccount.find((row) => row.id === reconciliation.id && row.kind === kind);
        expect({ cash: of('CASH'), transfer: of('REGULAR') }).toEqual({
          cash: { id: reconciliation.id, kind: 'CASH', amount: reconciliation.realCash, note: reconciliation.cashNote },
          transfer: { id: reconciliation.id, kind: 'REGULAR', amount: reconciliation.realTransfer, note: reconciliation.transferNote },
        });
      }
      expect(byAccount).toHaveLength(4);
    }
  });

  it('changes nothing when run again, and leaves RLS forced and what is reconciled frozen', async () => {
    await withoutEntryAccounts();
    await migrate();
    const before = { entries: await entryAccounts(a), realMoney: await realMoney(a), balances: await balancesBy(a, 'account') };

    await migrate();

    expect({ entries: await entryAccounts(a), realMoney: await realMoney(a), balances: await balancesBy(a, 'account') }).toEqual(before);
    const forced = await ownerPool.query(
      `SELECT relname AS table, relrowsecurity AND relforcerowsecurity AS forced
       FROM pg_class WHERE relname IN ('entries', 'reconciliation_real_money') ORDER BY relname`,
    );
    expect(forced.rows).toEqual([
      { table: 'entries', forced: true },
      { table: 'reconciliation_real_money', forced: true },
    ]);
    await expect(
      asApp({ churchId: a.churchId }, (client) => client.query(`UPDATE entries SET account_id = account_id WHERE reconciliation_id IS NOT NULL AND type <> 'OPENING_BALANCE'`)),
    ).rejects.toThrow('it is not changed, only reversed');
    await expect(
      asApp({ churchId: a.churchId }, (client) => client.query(`UPDATE reconciliation_real_money SET note = 'Otra nota'`)),
    ).rejects.toThrow('is closed');
  });
});
