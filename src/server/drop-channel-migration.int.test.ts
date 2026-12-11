import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDb, type Db } from './db';
import { getLedger, getMinutes } from './treasury';

// The two migrations that take the channel (medio) out (issue #161): the first
// leaves the rules on the accounts; the second, which cannot be undone, drops
// the columns of the channel and the real money by channel. They run over a
// database of their own, built with the migrations that came before and filled
// as the app of then did: channel and account, real money on both sides.

const RULES = '20261214000000_rules_by_account';
const DROP = '20261214100000_drop_channel';

const TEMPLATE = 'alfoli_before_drop_channel_test';
const SCRATCH = 'alfoli_drop_channel_test';

const urlOf = (base: string, database: string) => {
  const url = new URL(base);
  url.pathname = `/${database}`;
  return url.toString();
};

const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const appRole = decodeURIComponent(new URL(process.env.DATABASE_URL_APP!).username);

const migration = (name: string) => readFile(`prisma/migrations/${name}/migration.sql`, 'utf8');

/** On a connection of its own: one that fails leaves its transaction open. */
async function run(database: string, sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: urlOf(process.env.DATABASE_URL!, database) });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

let owner: pg.Pool;
let app: pg.Pool;
let db: Db;
let connected = false;

/** Runs fn as the app role, inside the church. */
async function asApp<T>(churchId: string, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await app.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

type Church = Awaited<ReturnType<typeof churchWithHistory>>;

/**
 * A church with the whole life of the book before the change: opening balances
 * in cash and by transfer, a closed reconciliation with entries of every type
 * and its real money with notes, reversals still pending and a meeting open.
 */
async function churchWithHistory(name: string) {
  const [churchId, userId, cashId, nequiId, tithesId, offeringsId, titheOfTithesId, ministryId, memberId] = Array.from(
    { length: 9 },
    () => randomUUID(),
  );
  const [openingId, meetingId, openId] = [randomUUID(), randomUUID(), randomUUID()];
  await app.query(
    `INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ($1, $2, $3, false, now(), now())`,
    [userId, `Tesorero ${name}`, `${userId}@ejemplo.test`],
  );

  await asApp(churchId, async (client) => {
    const q = (sql: string, values: unknown[]) => client.query(sql, values);
    await q('INSERT INTO churches (id, name) VALUES ($1, $2)', [churchId, name]);
    await q(`INSERT INTO memberships (id, church_id, user_id, role) VALUES ($1, $2, $3, 'TREASURER')`, [randomUUID(), churchId, userId]);
    await q(
      `INSERT INTO money_accounts (id, church_id, name, kind, created_at)
       VALUES ($1, $3, 'Efectivo', 'CASH', '2026-01-01'), ($2, $3, 'Nequi del tesorero', 'REGULAR', '2026-01-02')`,
      [cashId, nequiId, churchId],
    );
    await q(
      `INSERT INTO funds (id, church_id, name, kind)
       VALUES ($1, $4, 'Diezmos', 'TITHES'), ($2, $4, 'Ofrendas', 'OFFERINGS'), ($3, $4, 'Diezmo de diezmos', 'TITHE_OF_TITHES')`,
      [tithesId, offeringsId, titheOfTithesId, churchId],
    );
    await q(`INSERT INTO ministries (id, church_id, name, kind) VALUES ($1, $2, 'Administración', 'ADMINISTRATION')`, [ministryId, churchId]);
    await q(`INSERT INTO members (id, church_id, name, type) VALUES ($1, $2, 'Familia Prueba Inventada', 'FAMILY')`, [memberId, churchId]);

    const entry = async (fields: Record<string, unknown>) => {
      const row: Record<string, unknown> = { id: randomUUID(), church_id: churchId, recorded_by: userId, concept: 'Inventado', ...fields };
      const columns = Object.keys(row);
      await q(
        `INSERT INTO entries (${columns.join(', ')}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(', ')})`,
        Object.values(row),
      );
      return row.id as string;
    };
    const cash = { channel: 'CASH', account_id: cashId };
    const transfer = { channel: 'TRANSFER', account_id: nequiId };
    const open = async (id: string, date: string, opening = false) =>
      q(
        `INSERT INTO reconciliations (id, church_id, fortnight, meeting_date, opened_by, opening) VALUES ($1, $2, $3, $3, $4, $5)`,
        [id, churchId, date, userId, opening],
      );
    const realMoney = async (id: string, cashAmount: string, cashNote: string | null, transferAmount: string, transferNote: string | null) => {
      await q(
        'UPDATE reconciliations SET real_cash = $2, cash_note = $3, real_transfer = $4, transfer_note = $5 WHERE id = $1',
        [id, cashAmount, cashNote, transferAmount, transferNote],
      );
      await q(
        `INSERT INTO reconciliation_real_money (church_id, reconciliation_id, account_id, amount, note)
         VALUES ($1, $2, $3, $4, $5), ($1, $2, $6, $7, $8)`,
        [churchId, id, cashId, cashAmount, cashNote, nequiId, transferAmount, transferNote],
      );
    };
    const close = async (id: string, closedAt: string) => {
      await q('UPDATE entries SET reconciliation_id = $1 WHERE reconciliation_id IS NULL', [id]);
      await q(`INSERT INTO reconciliation_attendees (church_id, reconciliation_id, user_id, name) VALUES ($1, $2, $3, $4)`, [
        churchId, id, userId, `Tesorero ${name}`,
      ]);
      await q(`UPDATE reconciliations SET status = 'CLOSED', closed_at = $2, closed_by = $3 WHERE id = $1`, [id, closedAt, userId]);
    };

    await open(openingId, '2026-10-31', true);
    await entry({ type: 'OPENING_BALANCE', date: '2026-10-31', amount: 500000, fund_id: tithesId, ...cash });
    await entry({ type: 'OPENING_BALANCE', date: '2026-10-31', amount: 200000, fund_id: offeringsId, ...transfer });
    await realMoney(openingId, '500000', null, '200000', 'Extracto de Nequi');
    await close(openingId, '2026-11-08T20:00:00Z');

    await open(meetingId, '2026-11-15');
    await entry({ type: 'INCOME', date: '2026-11-12', amount: 150000, fund_id: tithesId, member_id: memberId, ...transfer });
    await entry({ type: 'INCOME', date: '2026-11-13', amount: 80000, fund_id: offeringsId, loose_cash_of_id: meetingId, ...cash });
    await entry({ type: 'INCOME', date: '2026-11-13', amount: 40000, fund_id: offeringsId, counted_transfer_of_id: meetingId, ...transfer });
    const expense = await entry({ type: 'EXPENSE', date: '2026-11-14', amount: 30000, fund_id: offeringsId, ministry_id: ministryId, ...cash });
    const deposit = await entry({
      type: 'CHANNEL_TRANSFER', date: '2026-11-15', amount: 50000, fund_id: tithesId, ...cash, to_channel: 'TRANSFER', to_account_id: nequiId,
    });
    await entry({ type: 'FUND_TRANSFER', date: '2026-11-15', amount: 20000, fund_id: offeringsId, to_fund_id: titheOfTithesId, ...transfer });
    await realMoney(meetingId, '490000', 'Faltan unos billetes', '420000', null);
    await close(meetingId, '2026-11-15T20:00:00Z');

    // Pending: two reversals, of an expense and of a transfer between accounts.
    await entry({ type: 'REVERSAL', date: '2026-11-25', amount: 30000, fund_id: offeringsId, ministry_id: ministryId, reverses_id: expense, reversal_reason: 'Repetido', ...cash });
    await entry({
      type: 'REVERSAL', date: '2026-11-25', amount: 50000, fund_id: tithesId, reverses_id: deposit, reversal_reason: 'Otra fecha', ...cash,
      to_channel: 'TRANSFER', to_account_id: nequiId,
    });
    await entry({
      type: 'CHANNEL_TRANSFER', date: '2026-11-26', amount: 10000, fund_id: offeringsId, ...transfer, to_channel: 'CASH', to_account_id: cashId,
    });
    await open(openId, '2026-11-30');
    await realMoney(openId, '100000', null, '300000', 'Sin extracto');
  });

  return { churchId, userId, cashId, nequiId, openingId, meetingId, openId };
}

/** What the book said by channel, added up straight from the old columns. */
const BY_CHANNEL = `
  WITH moves AS (
    SELECT e.id, e.reconciliation_id, e.fund_id, e.to_fund_id, e.channel::text AS origin, e.to_channel::text AS destination,
           COALESCE(original.type, e.type)::text AS type,
           CASE WHEN e.type = 'REVERSAL' THEN -e.amount ELSE e.amount END AS amount
    FROM entries e LEFT JOIN entries original ON original.id = e.reverses_id
  ),
  effects AS (
    SELECT reconciliation_id, fund_id, origin AS channel, type,
           CASE WHEN type IN ('INCOME', 'OPENING_BALANCE') THEN amount ELSE -amount END AS amount, amount AS moved
    FROM moves
    UNION ALL SELECT reconciliation_id, to_fund_id, origin, 'TO', amount, 0 FROM moves WHERE type = 'FUND_TRANSFER'
    UNION ALL SELECT reconciliation_id, fund_id, destination, 'TO', amount, 0 FROM moves WHERE type = 'CHANNEL_TRANSFER'
  )`;

const ACCOUNT_OF: Record<string, string> = { CASH: 'Efectivo', TRANSFER: 'Nequi del tesorero' };

/** The balance of each account today in the fund General, and each closed minutes account by account, as the old columns say. */
const bookByChannel = ({ churchId }: Church) =>
  asApp(churchId, async (client) => ({
    // The book of today is that of the fund General, which the Diezmos and the Ofrendas became (issue 173).
    general: (await client.query(`${BY_CHANNEL}
      SELECT channel, sum(amount)::numeric(14, 2)::text AS balance FROM effects
      WHERE fund_id IN (SELECT id FROM funds WHERE kind <> 'TITHE_OF_TITHES') GROUP BY channel ORDER BY channel`)).rows,
    minutes: (await client.query(`${BY_CHANNEL}
      SELECT r.id, c.channel,
             COALESCE(sum(e.amount), 0)::numeric(14, 2)::text AS balance,
             COALESCE(sum(e.moved) FILTER (WHERE e.reconciliation_id = r.id AND e.type = 'INCOME'), 0)::numeric(14, 2)::text AS income,
             COALESCE(sum(e.moved) FILTER (WHERE e.reconciliation_id = r.id AND e.type = 'EXPENSE'), 0)::numeric(14, 2)::text AS expense,
             (CASE c.channel WHEN 'CASH' THEN r.real_cash ELSE r.real_transfer END)::text AS real,
             CASE c.channel WHEN 'CASH' THEN r.cash_note ELSE r.transfer_note END AS note
      FROM reconciliations r
      CROSS JOIN (VALUES ('CASH'), ('TRANSFER')) AS c(channel)
      LEFT JOIN effects e ON e.channel = c.channel
        AND e.reconciliation_id IN (SELECT id FROM reconciliations u WHERE u.status = 'CLOSED' AND u.closed_at <= r.closed_at)
      WHERE r.status = 'CLOSED'
      GROUP BY r.id, c.channel
      ORDER BY r.meeting_date, c.channel`)).rows,
  }));

/** Everything the migrations must leave alone. */
const rows = ({ churchId }: Church) =>
  asApp(churchId, async (client) => ({
    entries: (await client.query(`
      SELECT id, date::text, amount::text, fund_id, to_fund_id, account_id, to_account_id, reconciliation_id, reverses_id
      FROM entries ORDER BY id`)).rows,
    realMoney: (await client.query(`
      SELECT reconciliation_id, account_id, amount::text, note FROM reconciliation_real_money ORDER BY 1, 2`)).rows,
    reconciliations: (await client.query(`
      SELECT id, status::text, fortnight::text, closed_at FROM reconciliations ORDER BY id`)).rows,
  }));

const channelColumns = async () =>
  (await owner.query(`
    SELECT table_name || '.' || column_name AS column FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_name IN ('channel', 'to_channel', 'real_cash', 'cash_note', 'real_transfer', 'transfer_note')
    ORDER BY 1`)).rows.map((row) => row.column as string);

const forcedRls = async () =>
  (await owner.query(`
    SELECT relname FROM pg_class
    WHERE relname IN ('entries', 'money_accounts', 'reconciliations', 'reconciliation_real_money')
      AND relrowsecurity AND relforcerowsecurity`)).rowCount;

const cents = (amount: string | null) => (amount === null ? null : BigInt(amount.replace('.', '')));

beforeAll(async () => {
  await admin.query(`DROP DATABASE IF EXISTS ${TEMPLATE}`);
  await admin.query(`CREATE DATABASE ${TEMPLATE}`);
  await run(
    TEMPLATE,
    `GRANT USAGE ON SCHEMA public TO "${appRole}";
     ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "${appRole}";
     ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO "${appRole}";`,
  );
  // The first migration takes the grants away from the table Prisma keeps.
  await run(TEMPLATE, 'CREATE TABLE "_prisma_migrations" (id text)');
  const names = (await readdir('prisma/migrations', { withFileTypes: true }))
    .filter((item) => item.isDirectory() && item.name < RULES)
    .map((item) => item.name)
    .sort();
  for (const name of names) await run(TEMPLATE, await migration(name));
}, 60_000);

let a: Church;
let b: Church;

/**
 * The scratch database cannot be dropped with connections open, and the owner
 * may not terminate those of the app role: they are closed first.
 */
async function disconnect() {
  if (!connected) return;
  connected = false;
  await Promise.all([db.$disconnect(), owner.end(), app.end()]);
}

beforeEach(async () => {
  await disconnect();
  await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH}`);
  await admin.query(`CREATE DATABASE ${SCRATCH} TEMPLATE ${TEMPLATE}`);
  owner = new pg.Pool({ connectionString: urlOf(process.env.DATABASE_URL!, SCRATCH), max: 1 });
  app = new pg.Pool({ connectionString: urlOf(process.env.DATABASE_URL_APP!, SCRATCH), max: 2 });
  db = createDb(urlOf(process.env.DATABASE_URL_APP!, SCRATCH));
  connected = true;
  a = await churchWithHistory('Iglesia A');
  b = await churchWithHistory('Iglesia B');
});

afterAll(async () => {
  await disconnect();
  await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH}`);
  await admin.query(`DROP DATABASE IF EXISTS ${TEMPLATE}`);
  await admin.end();
});

const migrateRules = async () => run(SCRATCH, await migration(RULES));
const migrateDrop = async () => run(SCRATCH, await migration(DROP));
/** The ones that came after, which the app of now reads with. */
const migrateLater = async () => {
  const names = (await readdir('prisma/migrations', { withFileTypes: true }))
    .filter((item) => item.isDirectory() && item.name > DROP)
    .map((item) => item.name)
    .sort();
  for (const name of names) await run(SCRATCH, await migration(name));
};

describe('taking the channel out', () => {
  it('leaves the balances and the closed minutes, account by account, as the channels said', async () => {
    const before = { book: await bookByChannel(a), rows: await rows(a), rowsOfB: await rows(b) };
    expect(before.book.minutes).toHaveLength(4);

    await migrateRules();
    await migrateDrop();

    expect(await rows(a)).toEqual(before.rows);
    expect(await rows(b)).toEqual(before.rowsOfB);
    await migrateLater();
    const ledger = await getLedger(db, a.userId);
    expect(ledger.byAccount.map((line) => [line.name, line.balance])).toEqual(
      before.book.general.map((row) => [ACCOUNT_OF[row.channel], cents(row.balance)]),
    );
    for (const id of [a.openingId, a.meetingId]) {
      const minutes = (await getMinutes(db, a.userId, id))!;
      const lines = before.book.minutes.filter((row) => row.id === id);
      expect(minutes.differences).toMatchObject(
        lines.map((row) => ({ name: ACCOUNT_OF[row.channel], expected: cents(row.balance), real: cents(row.real), note: row.note })),
      );
      expect(minutes.totals.byAccount).toMatchObject(
        lines.map((row) => ({ name: ACCOUNT_OF[row.channel], balance: cents(row.balance), income: cents(row.income), expense: cents(row.expense) })),
      );
    }
  });

  it('drops every column of the channel and its type, and leaves RLS forced', async () => {
    await migrateRules();
    // The first one deletes nothing.
    expect(await channelColumns()).toHaveLength(6);

    await migrateDrop();

    expect(await channelColumns()).toEqual([]);
    expect((await owner.query(`SELECT 1 FROM pg_type WHERE typname = 'Channel'`)).rowCount).toBe(0);
    expect(await forcedRls()).toBe(4);
  });

  it('lets the app of before keep writing between the two: channel and account together', async () => {
    await migrateRules();

    await asApp(a.churchId, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, channel, account_id, to_channel, to_account_id, recorded_by)
         SELECT $1, church_id, 'CHANNEL_TRANSFER', '2026-11-27', 'Retiro', 1000, fund_id, 'TRANSFER', $2, 'CASH', $3, recorded_by
         FROM entries LIMIT 1`,
        [randomUUID(), a.nequiId, a.cashId],
      ),
    );
  });
});

describe('the migration that drops the channel refuses to run, and changes nothing', () => {
  /** A church where something has no account: the migration must not delete the only copy. */
  async function refused(corrupt: () => Promise<unknown>, reason: RegExp) {
    await migrateRules();
    await corrupt();

    await expect(migrateDrop()).rejects.toThrow(reason);

    expect(await channelColumns()).toHaveLength(6);
    expect(await forcedRls()).toBe(4);
    const values = await owner.query(`SELECT enumlabel FROM pg_enum WHERE enumlabel IN ('CHANNEL_TRANSFER', 'ACCOUNT_TRANSFER')`);
    expect(values.rows).toEqual([{ enumlabel: 'CHANNEL_TRANSFER' }]);
  }
  const change = (sql: string, values: unknown[]) => asApp(b.churchId, (client) => client.query(sql, values));

  it('with an entry without its account', async () => {
    await refused(async () => {
      await owner.query('ALTER TABLE entries ALTER COLUMN account_id DROP NOT NULL');
      await change(`UPDATE entries SET account_id = NULL WHERE reconciliation_id IS NULL AND type = 'CHANNEL_TRANSFER'`, []);
    }, /1 entries without their account/);
  });

  it('with a transfer between accounts without its account of destination', async () => {
    await refused(async () => {
      await owner.query('ALTER TABLE entries DROP CONSTRAINT entries_type_fields');
      await change(`UPDATE entries SET to_account_id = NULL WHERE reconciliation_id IS NULL AND type = 'CHANNEL_TRANSFER'`, []);
    }, /1 entries without their account/);
  });

  it.each([
    ['cash', 'cashId'],
    ['a transfer', 'nequiId'],
  ] as const)('with real money in %s that is not in its account', async (_, account) => {
    await refused(
      () => change('DELETE FROM reconciliation_real_money WHERE reconciliation_id = $1 AND account_id = $2', [b.openId, b[account]]),
      /1 amounts of real money without their account/,
    );
  });

  it.each([
    ['amount', `UPDATE reconciliations SET real_cash = 1 WHERE id = $1`],
    ['note', `UPDATE reconciliations SET transfer_note = 'Otra nota' WHERE id = $1`],
  ])('with real money whose %s is not the one of its account', async (_, sql) => {
    await refused(() => change(sql, [b.openId]), /1 amounts of real money without their account/);
  });
});
