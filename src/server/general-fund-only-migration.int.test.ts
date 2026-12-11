import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from './db';
import { getMinutes, getReconciliations, recordOutflow } from './treasury';

// The migration that makes the reconciliation compare the real money with the
// fund General only (issue 173). The ones closed before compared it with every
// fund together, and their minutes must give the same figures: they keep false.
// The open one, and every one opened since, count the General only. It runs
// over a database of its own, built with the migrations that came before and
// filled as the app of then did.

const MIGRATION = '20261218000000_reconciliation_general_fund_only';

const TEMPLATE = 'alfoli_before_general_fund_only_test';
const SCRATCH = 'alfoli_general_fund_only_test';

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

let app: pg.Pool;
let db: Db;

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

const ids = {
  church: randomUUID(),
  user: randomUUID(),
  cash: randomUUID(),
  nequi: randomUUID(),
  general: randomUUID(),
  titheOfTithes: randomUUID(),
  closed: randomUUID(),
  open: randomUUID(),
};

/**
 * In invented figures: a meeting of 6-dic, closed, that took an offering of
 * $1.000.000 in Efectivo and moved $100.000 of it to the Diezmo de diezmos;
 * the real money noted in Efectivo was $1.000.000, every fund together, so it
 * squared. And the meeting of 20-dic, open, with an offering of $500.000.
 */
async function churchOfBefore() {
  const { church, user, cash, nequi, general, titheOfTithes, closed, open } = ids;
  await app.query(
    `INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ($1, 'Tesorero Inventado', $2, false, now(), now())`,
    [user, `${user}@ejemplo.test`],
  );
  await asApp(church, async (client) => {
    const q = (sql: string, values: unknown[]) => client.query(sql, values);
    await q('INSERT INTO churches (id, name) VALUES ($1, $2)', [church, 'Iglesia Inventada']);
    await q(`INSERT INTO memberships (id, church_id, user_id, role) VALUES ($1, $2, $3, 'TREASURER')`, [randomUUID(), church, user]);
    await q(
      `INSERT INTO money_accounts (id, church_id, name, kind, created_at)
       VALUES ($1, $3, 'Efectivo', 'CASH', '2026-01-01'), ($2, $3, 'Nequi del tesorero', 'REGULAR', '2026-01-02')`,
      [cash, nequi, church],
    );
    await q(
      `INSERT INTO funds (id, church_id, name, kind) VALUES ($1, $3, 'General', 'GENERAL'), ($2, $3, 'Diezmo de diezmos', 'TITHE_OF_TITHES')`,
      [general, titheOfTithes, church],
    );
    // Every entry is born pending; the closing takes them, as the triggers ask.
    const entry = (fields: Record<string, unknown>) => {
      const row: Record<string, unknown> = { id: randomUUID(), church_id: church, recorded_by: user, account_id: cash, fund_id: general, ...fields };
      const columns = Object.keys(row);
      return q(`INSERT INTO entries (${columns.join(', ')}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(', ')})`, Object.values(row));
    };
    await q(
      `INSERT INTO reconciliations (id, church_id, fortnight, meeting_date, opened_by, opened_at) VALUES ($1, $2, '2026-11-30', '2026-12-06', $3, '2026-12-06T20:00:00Z')`,
      [closed, church, user],
    );
    await entry({ type: 'INCOME', date: '2026-11-29', concept: 'Ofrenda', amount: '1000000.00', income_class: 'OFFERING' });
    await entry({ type: 'FUND_TRANSFER', date: '2026-12-06', concept: 'Traslado al Diezmo de diezmos', amount: '100000.00', to_fund_id: titheOfTithes });
    await q(`INSERT INTO reconciliation_real_money (church_id, reconciliation_id, account_id, amount) VALUES ($1, $2, $3, '1000000.00')`, [church, closed, cash]);
    await q('UPDATE entries SET reconciliation_id = $1 WHERE reconciliation_id IS NULL', [closed]);
    await q(`INSERT INTO reconciliation_attendees (church_id, reconciliation_id, user_id, name) VALUES ($1, $2, $3, 'Tesorero Inventado')`, [church, closed, user]);
    await q(`UPDATE reconciliations SET status = 'CLOSED', closed_at = '2026-12-06T22:00:00Z', closed_by = $2, tithe_transfer = '100000.00' WHERE id = $1`, [
      closed,
      user,
    ]);

    await q(
      `INSERT INTO reconciliations (id, church_id, fortnight, meeting_date, opened_by, opened_at) VALUES ($1, $2, '2026-12-15', '2026-12-20', $3, '2026-12-20T20:00:00Z')`,
      [open, church, user],
    );
    await entry({ type: 'INCOME', date: '2026-12-15', concept: 'Ofrenda', amount: '500000.00', income_class: 'OFFERING' });
  });
}

beforeAll(async () => {
  await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH}`);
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
    .filter((item) => item.isDirectory())
    .map((item) => item.name)
    .sort();
  for (const name of names.filter((one) => one < MIGRATION)) await run(TEMPLATE, await migration(name));

  await admin.query(`CREATE DATABASE ${SCRATCH} TEMPLATE ${TEMPLATE}`);
  app = new pg.Pool({ connectionString: urlOf(process.env.DATABASE_URL_APP!, SCRATCH), max: 2 });
  db = createDb(urlOf(process.env.DATABASE_URL_APP!, SCRATCH));
  await churchOfBefore();
  // This one and the ones after it, as the deploy applies them.
  for (const name of names.filter((one) => one >= MIGRATION)) await run(SCRATCH, await migration(name));
}, 120_000);

afterAll(async () => {
  await db?.$disconnect();
  await app?.end();
  await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH}`);
  await admin.query(`DROP DATABASE IF EXISTS ${TEMPLATE}`);
  await admin.end();
});

describe('the migration of the reconciliation with the fund General only', () => {
  it('leaves the minutes of the reconciliation closed before with the same figures: it counted every fund', async () => {
    const before = await getMinutes(db, ids.user, ids.closed);

    expect(before!.sheet.control!.accounts.map(({ accountId, expected, real, difference }) => ({ accountId, expected, real, difference }))).toEqual([
      { accountId: ids.cash, expected: 100_000_000n, real: 100_000_000n, difference: 0n },
      { accountId: ids.nequi, expected: 0n, real: null, difference: null },
    ]);
    // The outflows of the funds, later, do not change them either.
    await recordOutflow(db, ids.user, ids.titheOfTithes, { date: '2026-12-07', concept: 'Baterista', amount: '60.000' });
    expect(await getMinutes(db, ids.user, ids.closed)).toEqual(before);
  });

  it('makes the open reconciliation, and the ones opened since, count the fund General only', async () => {
    const flags = await asApp(ids.church, async (client) =>
      (await client.query(`SELECT id, general_fund_only FROM reconciliations ORDER BY opened_at`)).rows,
    );
    expect(flags).toEqual([
      { id: ids.closed, general_fund_only: false },
      { id: ids.open, general_fund_only: true },
    ]);
    const { open, closed } = await getReconciliations(db, ids.user, new Date('2026-12-20T21:00:00Z'));

    // $1.000.000 less the $100.000 of the distribution, plus the $500.000 of the offering.
    expect(open!.differences.find((line) => line.accountId === ids.cash)).toMatchObject({ expected: 140_000_000n });
    expect(closed[0].differences.find((line) => line.accountId === ids.cash)).toMatchObject({ expected: 100_000_000n, difference: 0n });
  });
});
