import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { titheOfTithes } from '@/domain/tithe-of-tithes';
import { createDb, type Db } from './db';
import { getLedger, getMinutes, getReconciliations, listFunds, recordIncome, setFundActive } from './treasury';

// The migrations that join the funds of tithes and of offerings in one fund
// General (issue 162): the first two only add (the kind, the class of the
// income); the third, which cannot be undone, moves the entries of both funds
// to the General and leaves those funds deactivated and empty. They run over a
// database of their own, built with the migrations that came before and filled
// as the app of then did: tithes in the fund of tithes, offerings in that of
// offerings.

const KIND = '20261215000000_general_fund_kind';
const CLASS = '20261215100000_income_class';
const MOVE = '20261215200000_general_fund';

const TEMPLATE = 'alfoli_before_general_fund_test';
const SCRATCH = 'alfoli_general_fund_test';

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

const pesos = (amount: number) => BigInt(amount) * 100n;

type Book = Awaited<ReturnType<typeof bookOf>>;

/**
 * A church with the whole life of the book before the change, in invented
 * figures: opening balances in both funds (two of them in Efectivo), two closed
 * meetings with their transfer to the Diezmo de diezmos, envelopes, anonymous
 * tithes, loose cash, transfers of the count, an expense of the offerings, the
 * reversal of a tithe, and a meeting open with what is still pending.
 */
async function churchWithHistory(name: string, extra: { generalTaken?: boolean } = {}) {
  const [churchId, userId, cashId, nequiId, tithesId, offeringsId, titheOfTithesId, templeId, ministryId, memberId] = Array.from(
    { length: 10 },
    () => randomUUID(),
  );
  const [openingId, firstId, secondId, openId] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  await app.query(
    `INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ($1, $2, $3, false, now(), now())`,
    [userId, `Tesorero ${name}`, `${userId}@ejemplo.test`],
  );
  const ids: Record<string, string> = {};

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
       VALUES ($1, $5, 'Diezmos', 'TITHES'), ($2, $5, 'Ofrendas', 'OFFERINGS'), ($3, $5, 'Diezmo de diezmos', 'TITHE_OF_TITHES'),
              ($4, $5, $6, 'REGULAR')`,
      [tithesId, offeringsId, titheOfTithesId, templeId, churchId, extra.generalTaken ? 'general' : 'Protemplo'],
    );
    await q(`INSERT INTO ministries (id, church_id, name, kind) VALUES ($1, $2, 'Administración', 'ADMINISTRATION')`, [ministryId, churchId]);
    await q(`INSERT INTO members (id, church_id, name, type) VALUES ($1, $2, 'Familia Prueba Inventada', 'FAMILY')`, [memberId, churchId]);

    const entry = async (key: string, fields: Record<string, unknown>) => {
      const row: Record<string, unknown> = { id: randomUUID(), church_id: churchId, recorded_by: userId, concept: 'Inventado', account_id: cashId, ...fields };
      const columns = Object.keys(row);
      await q(
        `INSERT INTO entries (${columns.join(', ')}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(', ')})`,
        Object.values(row),
      );
      ids[key] = row.id as string;
    };
    const open = async (id: string, fortnight: string, meeting: string, opening = false) =>
      q(
        `INSERT INTO reconciliations (id, church_id, fortnight, meeting_date, opened_by, opening) VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, churchId, fortnight, meeting, userId, opening],
      );
    const realMoney = async (id: string, cash: number, nequi: number) =>
      q(
        `INSERT INTO reconciliation_real_money (church_id, reconciliation_id, account_id, amount, note)
         VALUES ($1, $2, $3, $4, NULL), ($1, $2, $5, $6, 'Extracto inventado')`,
        [churchId, id, cashId, cash, nequiId, nequi],
      );
    const close = async (id: string, closedAt: string, fields: { counted?: number; titheTransfer?: number } = {}) => {
      await q('UPDATE reconciliations SET counted_cash = $2, tithe_transfer = $3 WHERE id = $1', [id, fields.counted ?? null, fields.titheTransfer ?? null]);
      await q('UPDATE entries SET reconciliation_id = $1 WHERE reconciliation_id IS NULL', [id]);
      await q(`INSERT INTO reconciliation_attendees (church_id, reconciliation_id, user_id, name) VALUES ($1, $2, $3, $4)`, [
        churchId, id, userId, `Tesorero ${name}`,
      ]);
      await q(`UPDATE reconciliations SET status = 'CLOSED', closed_at = $2, closed_by = $3 WHERE id = $1`, [id, closedAt, userId]);
    };
    const inNequi = { account_id: nequiId };
    const tithe = { type: 'INCOME', fund_id: tithesId };
    const offering = { type: 'INCOME', fund_id: offeringsId };

    // The opening balances: tithes and offerings in Efectivo, offerings in the Nequi.
    await open(openingId, '2026-10-31', '2026-11-03', true);
    await entry('openingTithes', { type: 'OPENING_BALANCE', date: '2026-10-31', amount: 500000, fund_id: tithesId });
    await entry('openingOfferings', { type: 'OPENING_BALANCE', date: '2026-10-31', amount: 200000, fund_id: offeringsId });
    await entry('openingNequi', { type: 'OPENING_BALANCE', date: '2026-10-31', amount: 100000, fund_id: offeringsId, ...inNequi });
    await entry('openingTemple', { type: 'OPENING_BALANCE', date: '2026-10-31', amount: 50000, fund_id: templeId });
    await realMoney(openingId, 750000, 100000);
    await close(openingId, '2026-11-08T20:00:00Z');

    await open(firstId, '2026-11-15', '2026-11-16');
    await entry('envelope', { ...tithe, date: '2026-11-15', concept: 'Diezmo', amount: 150000, member_id: memberId });
    await entry('anonymous', { ...tithe, date: '2026-11-15', concept: 'Diezmo anónimo', amount: 60000, anonymous: true, counted_transfer_of_id: firstId, ...inNequi });
    await entry('looseCash', { ...offering, date: '2026-11-15', concept: 'Ofrenda suelta', amount: 80000, loose_cash_of_id: firstId });
    await entry('offeringTransfer', { ...offering, date: '2026-11-15', concept: 'Ofrenda', amount: 40000, counted_transfer_of_id: firstId, ...inNequi });
    await entry('expense', { type: 'EXPENSE', date: '2026-11-14', concept: 'Aseo', amount: 30000, fund_id: offeringsId, ministry_id: ministryId });
    await entry('temple', { type: 'INCOME', date: '2026-11-14', concept: 'Venta de empanadas', amount: 20000, fund_id: templeId });
    await entry('firstTransfer', {
      type: 'FUND_TRANSFER', date: '2026-11-16', concept: 'Traslado al Diezmo de diezmos', amount: 21000, fund_id: tithesId, to_fund_id: titheOfTithesId,
    });
    await realMoney(firstId, 970000, 200000);
    await close(firstId, '2026-11-16T20:00:00Z', { counted: 250000, titheTransfer: 21000 });

    await open(secondId, '2026-11-30', '2026-12-01');
    await entry('reversedEnvelope', {
      type: 'REVERSAL', date: '2026-11-25', concept: 'Anulación: Diezmo', amount: 150000, fund_id: tithesId, member_id: memberId,
      reverses_id: ids.envelope, reversal_reason: 'Era de otra familia',
    });
    await entry('secondEnvelope', { ...tithe, date: '2026-11-30', concept: 'Diezmo', amount: 300000, member_id: memberId });
    await entry('secondTransfer', {
      type: 'FUND_TRANSFER', date: '2026-12-01', concept: 'Traslado al Diezmo de diezmos', amount: 15000, fund_id: tithesId, to_fund_id: titheOfTithesId,
    });
    await realMoney(secondId, 1120000, 200000);
    await close(secondId, '2026-12-01T20:00:00Z', { counted: 300000, titheTransfer: 15000 });

    // Still pending, with the next meeting open.
    await open(openId, '2026-12-15', '2026-12-16');
    await entry('pendingTithe', { ...tithe, date: '2026-12-15', concept: 'Diezmo', amount: 70000, member_id: memberId, ...inNequi });
    await entry('pendingAnonymous', { ...tithe, date: '2026-12-15', concept: 'Diezmo anónimo', amount: 30000, anonymous: true });
    await entry('pendingLooseCash', { ...offering, date: '2026-12-15', concept: 'Ofrenda suelta', amount: 25000, loose_cash_of_id: openId });
    await entry('reversedOffering', {
      type: 'REVERSAL', date: '2026-12-10', concept: 'Anulación: Ofrenda', amount: 40000, fund_id: offeringsId,
      reverses_id: ids.offeringTransfer, reversal_reason: 'Repetida', ...inNequi,
    });
    await entry('pendingExpense', { type: 'EXPENSE', date: '2026-12-12', concept: 'Papelería', amount: 5000, fund_id: tithesId, ministry_id: ministryId });
  });

  return { churchId, userId, cashId, nequiId, tithesId, offeringsId, titheOfTithesId, templeId, ministryId, memberId, ids, closedIds: [openingId, firstId, secondId], openId };
}

type Church = Awaited<ReturnType<typeof churchWithHistory>>;

/** The effects of every entry on its funds and accounts, with the kind of the fund before the change. */
const EFFECTS = `
  WITH moves AS (
    SELECT e.id, e.reconciliation_id, e.fund_id, e.to_fund_id, e.account_id, e.to_account_id, e.loose_cash_of_id,
           e.type::text AS own, COALESCE(original.type, e.type)::text AS type,
           CASE WHEN e.type = 'REVERSAL' THEN -e.amount ELSE e.amount END AS amount
    FROM entries e LEFT JOIN entries original ON original.id = e.reverses_id
  ),
  effects AS (
    SELECT reconciliation_id, fund_id, account_id,
           CASE WHEN type IN ('INCOME', 'OPENING_BALANCE') THEN amount ELSE -amount END AS amount
    FROM moves
    UNION ALL SELECT reconciliation_id, to_fund_id, account_id, amount FROM moves WHERE type = 'FUND_TRANSFER'
    UNION ALL SELECT reconciliation_id, fund_id, to_account_id, amount FROM moves WHERE type = 'ACCOUNT_TRANSFER'
  )`;

const cents = (amount: string | null) => (amount === null ? 0n : BigInt(amount.replace('.', '')));

/**
 * What the app of before showed, added up straight from the funds of tithes and
 * of offerings: the summary of the fortnight, the totals of tithes and, for each
 * closed meeting, the tithes of its minutes, its counted cash and its totals.
 */
const bookOf = ({ churchId, closedIds }: Church) =>
  asApp(churchId, async (client) => {
    const one = async (sql: string, values: unknown[] = []) =>
      cents((await client.query(`${EFFECTS} ${sql}`, values)).rows[0].sum as string | null);
    const pendingOf = (kind: string, more = '') =>
      one(
        `SELECT sum(m.amount)::numeric(14, 2)::text FROM moves m JOIN funds f ON f.id = m.fund_id
         JOIN money_accounts a ON a.id = m.account_id
         WHERE m.reconciliation_id IS NULL AND m.type = 'INCOME' AND f.kind::text = $1 ${more}`,
        [kind],
      );
    const previous = await one(
      `SELECT sum(e.amount)::numeric(14, 2)::text FROM effects e JOIN funds f ON f.id = e.fund_id
       WHERE e.reconciliation_id IS NOT NULL AND f.kind::text IN ('TITHES', 'OFFERINGS')`,
    );
    const tithes = await pendingOf('TITHES');
    const offerings = await pendingOf('OFFERINGS');
    const minutes = [];
    for (const id of closedIds) {
      const taken = (kind: string, more = '') =>
        one(
          `SELECT sum(m.amount)::numeric(14, 2)::text FROM moves m JOIN funds f ON f.id = m.fund_id
           JOIN money_accounts a ON a.id = m.account_id
           WHERE m.reconciliation_id = $1 AND ${kind} ${more}`,
          [id],
        );
      const takenTithes = await taken(`m.type = 'INCOME' AND f.kind::text = 'TITHES'`);
      const row = (await client.query('SELECT counted_cash::text, tithe_transfer::text, closed_at FROM reconciliations WHERE id = $1', [id])).rows[0];
      minutes.push({
        id,
        tithe: { tithes: takenTithes, proposal: titheOfTithes(takenTithes), transferred: row.tithe_transfer === null ? null : cents(row.tithe_transfer) },
        countedCash:
          row.counted_cash === null
            ? null
            : {
                counted: cents(row.counted_cash),
                envelopes: await taken(`m.own = 'INCOME' AND a.kind = 'CASH' AND f.kind::text = 'TITHES'`),
                offerings: await taken(`m.own = 'INCOME' AND a.kind = 'CASH' AND f.kind::text = 'OFFERINGS' AND m.loose_cash_of_id = $1`),
                reversals: await taken(`m.own = 'REVERSAL' AND m.type = 'INCOME' AND a.kind = 'CASH'`),
              },
        total: {
          income: await taken(`m.type = 'INCOME'`),
          expense: await taken(`m.type = 'EXPENSE'`),
          balance: await one(
            `SELECT sum(e.amount)::numeric(14, 2)::text FROM effects e
             WHERE e.reconciliation_id IN (SELECT id FROM reconciliations WHERE status = 'CLOSED' AND closed_at <= $1)`,
            [row.closed_at],
          ),
        },
        byAccount: (
          await client.query(
            `${EFFECTS} SELECT a.name, COALESCE(sum(e.amount), 0)::numeric(14, 2)::text AS balance
             FROM money_accounts a LEFT JOIN effects e ON e.account_id = a.id
               AND e.reconciliation_id IN (SELECT id FROM reconciliations WHERE status = 'CLOSED' AND closed_at <= $1)
             GROUP BY a.name, a.created_at ORDER BY a.created_at`,
            [row.closed_at],
          )
        ).rows.map((line) => ({ name: line.name as string, balance: cents(line.balance) })),
        movements: (await client.query('SELECT id, amount::text FROM entries WHERE reconciliation_id = $1 ORDER BY id', [id])).rows,
      });
    }
    return {
      summary: { tithes, offerings, fortnight: tithes + offerings, previous, total: tithes + offerings + previous },
      titheTotals: {
        total: tithes,
        envelopes: await pendingOf('TITHES', `AND m.own = 'INCOME' AND a.kind = 'CASH'`),
        transfers: await pendingOf('TITHES', `AND m.own = 'INCOME' AND a.kind <> 'CASH'`),
        reversals: await pendingOf('TITHES', `AND m.own = 'REVERSAL'`),
      },
      minutes,
    };
  });

/** Everything the migration must leave as it is: of every entry, all but its fund and its class. */
const entryRows = ({ churchId }: Pick<Church, 'churchId'>) =>
  asApp(churchId, async (client) => (await client.query(`
    SELECT id, type::text, date::text, concept, amount::text, account_id, to_account_id, member_id, anonymous, ministry_id,
           reconciliation_id, loose_cash_of_id, counted_transfer_of_id, reverses_id, reversal_reason, recorded_at
    FROM entries ORDER BY id`)).rows);

const fundsOf = ({ churchId }: Pick<Church, 'churchId'>) =>
  asApp(churchId, async (client) => (await client.query(`
    SELECT f.name, f.kind::text, f.active, (SELECT count(*)::int FROM entries e WHERE e.fund_id = f.id OR e.to_fund_id = f.id) AS entries
    FROM funds f ORDER BY f.name`)).rows);

const classOf = ({ churchId }: Pick<Church, 'churchId'>, id: string) =>
  asApp(churchId, async (client) => (await client.query('SELECT income_class::text AS class FROM entries WHERE id = $1', [id])).rows[0]?.class ?? null);

const forcedRls = async () =>
  (await owner.query(`
    SELECT relname FROM pg_class
    WHERE relname IN ('churches', 'funds', 'entries', 'reconciliations') AND relrowsecurity AND relforcerowsecurity`)).rowCount;

const fundKinds = async () =>
  (await owner.query(`SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'FundKind' ORDER BY enumsortorder`)).rows.map(
    (row) => row.enumlabel as string,
  );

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
    .filter((item) => item.isDirectory() && item.name < KIND)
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
  b = await churchWithHistory('Iglesia B', { generalTaken: true });
});

afterAll(async () => {
  await disconnect();
  await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH}`);
  await admin.query(`DROP DATABASE IF EXISTS ${TEMPLATE}`);
  await admin.end();
});

const migrateAdding = async () => {
  await run(SCRATCH, await migration(KIND));
  await run(SCRATCH, await migration(CLASS));
};
/**
 * The move, and then the migrations that came after it: the app reads with the
 * code of now, which needs their tables (the outflows of a fund, issue 170).
 */
const migrateMoving = async () => {
  await run(SCRATCH, await migration(MOVE));
  const later = (await readdir('prisma/migrations', { withFileTypes: true }))
    .filter((item) => item.isDirectory() && item.name > MOVE)
    .map((item) => item.name)
    .sort();
  for (const name of later) await run(SCRATCH, await migration(name));
};

/** What the app shows now, read as the app does. */
async function bookNow({ userId, closedIds }: Church) {
  const { open, titheTotals } = await getReconciliations(db, userId, new Date('2026-12-16T15:00:00Z'));
  const minutes = await Promise.all(closedIds.map(async (id) => (await getMinutes(db, userId, id))!));
  return { summary: open!.summary, titheTotals, minutes };
}

describe('the fund General', () => {
  let before: Book;

  beforeEach(async () => {
    before = await bookOf(a);
    // The figures of the invented church, as the app of before showed them.
    expect(before.summary).toEqual({
      tithes: pesos(100_000),
      offerings: pesos(-15_000),
      fortnight: pesos(85_000),
      previous: pesos(1_214_000),
      total: pesos(1_299_000),
    });
    expect(before.minutes.map((line) => line.tithe)).toEqual([
      { tithes: 0n, proposal: 0n, transferred: null },
      { tithes: pesos(210_000), proposal: pesos(21_000), transferred: pesos(21_000) },
      { tithes: pesos(150_000), proposal: pesos(15_000), transferred: pesos(15_000) },
    ]);
  });

  it('leaves the summary of the fortnight, the totals of tithes and the minutes as they were', async () => {
    await migrateAdding();
    await migrateMoving();

    const now = await bookNow(a);
    expect(now.summary).toEqual({
      tithes: before.summary.tithes,
      offerings: before.summary.offerings,
      fortnight: before.summary.fortnight,
      previous: { balance: before.summary.previous, closed: { fortnight: '2026-11-30', opening: false } },
      total: before.summary.total,
    });
    expect(now.titheTotals.fortnight).toEqual(before.titheTotals);
    // The Saldo anterior is now that of the fund General: the same of the summary.
    expect(now.titheTotals.previous.balance).toBe(before.summary.previous);
    for (const [index, minutes] of now.minutes.entries()) {
      const was = before.minutes[index];
      expect(minutes.tithe).toEqual(was.tithe);
      expect(minutes.countedCash && {
        counted: minutes.countedCash.counted,
        envelopes: minutes.countedCash.envelopes,
        offerings: minutes.countedCash.offerings,
        reversals: minutes.countedCash.reversals,
      }).toEqual(was.countedCash);
      expect(minutes.totals.total).toEqual(was.total);
      expect(minutes.totals.byAccount.map(({ name, balance }) => ({ name, balance }))).toEqual(was.byAccount);
      // The opening balances of tithes and offerings in Efectivo are now one.
      const merged = index === 0 ? [before.minutes[0].movements.find((row) => row.id === a.ids.openingOfferings)] : [];
      expect(minutes.movements.map((row) => row.id).sort()).toEqual(
        was.movements.filter((row) => !merged.includes(row)).map((row) => row.id),
      );
    }
  });

  it('moves every entry of both funds to the General, as it was, and leaves those funds deactivated and empty', async () => {
    const rowsBefore = await entryRows(a);
    const rowsOfB = await entryRows(b);

    await migrateAdding();
    await migrateMoving();

    expect(await fundsOf(a)).toEqual([
      { name: 'Diezmo de diezmos', kind: 'TITHE_OF_TITHES', active: true, entries: 2 },
      { name: 'Diezmos', kind: 'RETIRED', active: false, entries: 0 },
      { name: 'General', kind: 'GENERAL', active: true, entries: 16 },
      { name: 'Ofrendas', kind: 'RETIRED', active: false, entries: 0 },
      { name: 'Protemplo', kind: 'REGULAR', active: true, entries: 2 },
    ]);
    const merged = (row: { id: string }) => row.id === a.ids.openingOfferings || row.id === a.ids.openingTithes;
    expect((await entryRows(a)).filter((row) => !merged(row))).toEqual(rowsBefore.filter((row) => !merged(row)));
    expect((await entryRows(b)).filter((row) => row.id !== b.ids.openingOfferings && row.id !== b.ids.openingTithes)).toEqual(
      rowsOfB.filter((row) => row.id !== b.ids.openingOfferings && row.id !== b.ids.openingTithes),
    );
  });

  it('marks each income and its reversal of the fund of tithes as a tithe, and of the fund of offerings as an offering', async () => {
    await migrateAdding();
    await migrateMoving();

    for (const key of ['envelope', 'anonymous', 'secondEnvelope', 'pendingTithe', 'pendingAnonymous', 'reversedEnvelope']) {
      expect(await classOf(a, a.ids[key])).toBe('TITHE');
    }
    for (const key of ['looseCash', 'offeringTransfer', 'pendingLooseCash', 'reversedOffering']) {
      expect(await classOf(a, a.ids[key])).toBe('OFFERING');
    }
    // Neither an expense, a transfer, an income of another fund nor an opening balance has a class.
    for (const key of ['expense', 'pendingExpense', 'firstTransfer', 'temple', 'openingTemple', 'openingNequi']) {
      expect(await classOf(a, a.ids[key])).toBeNull();
    }
  });

  it('adds up in one the opening balances that both funds had in the same account, and leaves every one without a class', async () => {
    await migrateAdding();
    await migrateMoving();

    const openings = await asApp(a.churchId, async (client) =>
      (await client.query(`
        SELECT a.name AS account, f.name AS fund, e.amount::text, e.income_class::text AS class, e.reconciliation_id
        FROM entries e JOIN funds f ON f.id = e.fund_id JOIN money_accounts a ON a.id = e.account_id
        WHERE e.type = 'OPENING_BALANCE' ORDER BY a.created_at, f.name`)).rows,
    );
    // Efectivo had 500.000 of tithes and 200.000 of offerings: one of 700.000, which is neither. An opening
    // balance is not a tithe nor an offering, added up or not: the one of Nequi has no class either.
    expect(openings).toEqual([
      { account: 'Efectivo', fund: 'General', amount: '700000.00', class: null, reconciliation_id: a.closedIds[0] },
      { account: 'Efectivo', fund: 'Protemplo', amount: '50000.00', class: null, reconciliation_id: a.closedIds[0] },
      { account: 'Nequi del tesorero', fund: 'General', amount: '100000.00', class: null, reconciliation_id: a.closedIds[0] },
    ]);
  });

  it('leaves the funds of before retired: they are not activated again, by the app nor in the database', async () => {
    await migrateAdding();
    await migrateMoving();
    const retired = (await listFunds(db, a.userId)).filter((fund) => fund.kind === 'RETIRED');
    expect(retired.map((fund) => [fund.name, fund.active])).toEqual([
      ['Diezmos', false],
      ['Ofrendas', false],
    ]);

    for (const fund of retired) {
      // What were recorded there would not count as a tithe nor as an offering.
      await expect(setFundActive(db, a.userId, fund.id, true)).rejects.toThrow(
        `El fondo ${fund.name} se retiró al juntar los diezmos y las ofrendas en el fondo General: no se puede activar.`,
      );
      await expect(
        asApp(a.churchId, (client) => client.query('UPDATE funds SET active = true WHERE id = $1', [fund.id])),
      ).rejects.toThrow(/funds_retired_inactive/);
    }
  });

  it('gives each church its own fund General, named «Fondo General» where a fund is already called General', async () => {
    await migrateAdding();
    await migrateMoving();

    expect((await fundsOf(b)).filter((fund) => fund.kind === 'GENERAL')).toEqual([
      { name: 'Fondo General', kind: 'GENERAL', active: true, entries: 16 },
    ]);
    expect(await listFunds(db, a.userId)).toContainEqual(expect.objectContaining({ name: 'General', kind: 'GENERAL' }));
    expect((await listFunds(db, a.userId)).filter((fund) => fund.kind === 'GENERAL')).toHaveLength(1);
  });

  it('leaves the kinds of the funds of tithes and of offerings out, RLS forced and the reconciled entries frozen', async () => {
    await migrateAdding();
    expect(await fundKinds()).toEqual(['REGULAR', 'TITHE_OF_TITHES', 'TITHES', 'OFFERINGS', 'GENERAL']);

    await migrateMoving();

    expect(await fundKinds()).toEqual(['REGULAR', 'TITHE_OF_TITHES', 'GENERAL', 'RETIRED']);
    expect(await forcedRls()).toBe(4);
    await expect(
      asApp(a.churchId, (client) => client.query('UPDATE entries SET concept = $2 WHERE id = $1', [a.ids.envelope, 'Otro'])),
    ).rejects.toThrow(/is reconciled/);
  });

  it('then takes a tithe and an offering only in the fund General, and refuses an income of it without its class', async () => {
    await migrateAdding();
    await migrateMoving();
    const general = (await listFunds(db, a.userId)).find((fund) => fund.kind === 'GENERAL')!;

    const saved = await recordIncome(db, a.userId, {
      date: '2026-12-15', concept: '', amount: '10.000', fundId: general.id, incomeClass: 'TITHE', accountId: a.cashId, memberId: a.memberId,
    });
    expect(saved).toMatchObject({ fundId: general.id, incomeClass: 'TITHE', memberId: a.memberId });
    const insert = (fundId: string, incomeClass: string | null) =>
      asApp(a.churchId, (client) =>
        client.query(
          `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, recorded_by)
           VALUES ($1, $2, 'INCOME', '2026-12-15', 'Ofrenda', 1000, $3, $4, $5, $6)`,
          [randomUUID(), a.churchId, fundId, incomeClass, a.cashId, a.userId],
        ),
      );
    await expect(insert(general.id, null)).rejects.toThrow(/fund General/);
    await expect(insert(a.templeId, 'OFFERING')).rejects.toThrow(/fund General/);
    await insert(general.id, 'OFFERING');
    expect((await getLedger(db, a.userId)).byFund.find((line) => line.fundId === general.id)?.balance).toBe(pesos(1_305_000));
  });
});

describe('a transfer between the funds of tithes and of offerings', () => {
  it('is taken out with its reversal: in the fund General it would move nothing', async () => {
    const between = { type: 'FUND_TRANSFER', concept: 'De ofrendas a diezmos', amount: 10000, account_id: b.cashId, fund_id: b.offeringsId, to_fund_id: b.tithesId };
    const [closedOne, reversal, pendingOne] = [randomUUID(), randomUUID(), randomUUID()];
    // As if it had been closed with it: the triggers do not let a closed meeting take a new entry.
    await owner.query('ALTER TABLE entries DISABLE TRIGGER USER');
    await owner.query(`SELECT set_config('app.church_id', $1, false)`, [b.churchId]);
    await owner.query(
      `INSERT INTO entries (id, church_id, type, date, concept, amount, account_id, fund_id, to_fund_id, recorded_by, reconciliation_id)
       VALUES ($1, $2, $3, '2026-11-15', $4, $5, $6, $7, $8, $9, $10)`,
      [closedOne, b.churchId, between.type, between.concept, between.amount, between.account_id, between.fund_id, between.to_fund_id, b.userId, b.closedIds[1]],
    );
    await owner.query('ALTER TABLE entries ENABLE TRIGGER USER');
    await asApp(b.churchId, async (client) => {
      await client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, account_id, fund_id, to_fund_id, recorded_by, reverses_id, reversal_reason)
         VALUES ($1, $2, 'REVERSAL', '2026-12-10', 'Anulación', $3, $4, $5, $6, $7, $8, 'Sobraba')`,
        [reversal, b.churchId, between.amount, between.account_id, between.fund_id, between.to_fund_id, b.userId, closedOne],
      );
      await client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, account_id, fund_id, to_fund_id, recorded_by)
         VALUES ($1, $2, 'FUND_TRANSFER', '2026-12-11', $3, $4, $5, $6, $7, $8)`,
        [pendingOne, b.churchId, between.concept, between.amount, between.account_id, between.fund_id, between.to_fund_id, b.userId],
      );
    });
    const before = await bookOf(b);

    await migrateAdding();
    await migrateMoving();

    const ids = (await entryRows(b)).map((row) => row.id);
    expect(ids).not.toContain(closedOne);
    expect(ids).not.toContain(reversal);
    expect(ids).not.toContain(pendingOne);
    const now = await bookNow(b);
    expect(now.summary).toMatchObject({ tithes: before.summary.tithes, offerings: before.summary.offerings, total: before.summary.total });
    expect(now.minutes[1].totals.byAccount.map(({ name, balance }) => ({ name, balance }))).toEqual(before.minutes[1].byAccount);
  });
});

describe('the migration that moves the entries refuses to run, and changes nothing', () => {
  it('with a reversed opening balance where the other fund has one in the same account: they cannot be added up', async () => {
    await asApp(b.churchId, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, account_id, fund_id, recorded_by, reverses_id, reversal_reason)
         VALUES ($1, $2, 'REVERSAL', '2026-12-10', 'Anulación: Saldo inicial', 200000, $3, $4, $5, $6, 'Mal cargado')`,
        [randomUUID(), b.churchId, b.cashId, b.offeringsId, b.userId, b.ids.openingOfferings],
      ),
    );
    await migrateAdding();
    const rowsBefore = await entryRows(b);

    await expect(migrateMoving()).rejects.toThrow(/1 opening balances/);

    expect(await entryRows(b)).toEqual(rowsBefore);
    expect(await fundKinds()).toEqual(['REGULAR', 'TITHE_OF_TITHES', 'TITHES', 'OFFERINGS', 'GENERAL']);
    expect((await fundsOf(b)).some((fund) => fund.kind === 'GENERAL')).toBe(false);
    expect(await forcedRls()).toBe(4);
  });
});

describe('the migrations that only add', () => {
  it('let the app of before keep writing: a tithe in the fund of tithes, without a class', async () => {
    await migrateAdding();

    await asApp(a.churchId, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, account_id, member_id, recorded_by)
         VALUES ($1, $2, 'INCOME', '2026-12-15', 'Diezmo', 1000, $3, $4, $5, $6)`,
        [randomUUID(), a.churchId, a.tithesId, a.cashId, a.memberId, a.userId],
      ),
    );
    expect((await fundsOf(a)).map((fund) => fund.name)).not.toContain('General');
  });
});
