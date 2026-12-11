import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// The migration that makes each line item a payment or a transfer to a fund
// (issue 163): the ones there become payments of Administración, and every
// church gets the three fixed ones. It runs over a database of its own, built
// with the migrations that came before.

const MIGRATION = '20261216000000_line_item_types';

const TEMPLATE = 'alfoli_before_line_item_types_test';
const SCRATCH = 'alfoli_line_item_types_test';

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

let app: pg.Pool | undefined;

/** Runs fn as the app role, inside the church. */
async function asApp<T>(churchId: string, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await app!.connect();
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

/**
 * A church as it was before, in invented figures, with the line items given.
 * The first one has a reconciled expense: the migration must not touch it.
 */
async function churchWith(name: string, lineItems: { name: string; active?: boolean }[]) {
  const [churchId, userId, cashId, generalId, titheOfTithesId, administrationId, reconciliationId] = Array.from({ length: 7 }, () =>
    randomUUID(),
  );
  const lineItemIds = lineItems.map(() => randomUUID());
  await app!.query(
    `INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ($1, $2, $3, false, now(), now())`,
    [userId, `Tesorero ${name}`, `${userId}@ejemplo.test`],
  );
  await asApp(churchId, async (client) => {
    const q = (sql: string, values: unknown[]) => client.query(sql, values);
    await q('INSERT INTO churches (id, name) VALUES ($1, $2)', [churchId, name]);
    await q(`INSERT INTO memberships (id, church_id, user_id, role) VALUES ($1, $2, $3, 'TREASURER')`, [randomUUID(), churchId, userId]);
    await q(`INSERT INTO money_accounts (id, church_id, name, kind) VALUES ($1, $2, 'Efectivo', 'CASH')`, [cashId, churchId]);
    await q(
      `INSERT INTO funds (id, church_id, name, kind) VALUES ($1, $3, 'General', 'GENERAL'), ($2, $3, 'Apartado del diez', 'TITHE_OF_TITHES')`,
      [generalId, titheOfTithesId, churchId],
    );
    await q(`INSERT INTO ministries (id, church_id, name, kind) VALUES ($1, $2, 'Gastos generales', 'ADMINISTRATION')`, [
      administrationId,
      churchId,
    ]);
    for (const [index, item] of lineItems.entries()) {
      await q('INSERT INTO line_items (id, church_id, name, active) VALUES ($1, $2, $3, $4)', [
        lineItemIds[index],
        churchId,
        item.name,
        item.active ?? true,
      ]);
    }
    if (lineItemIds.length === 0) return;
    await q(
      `INSERT INTO reconciliations (id, church_id, fortnight, meeting_date, opened_by) VALUES ($1, $2, '2026-11-15', '2026-11-15', $3)`,
      [reconciliationId, churchId, userId],
    );
    await q(
      `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, account_id, ministry_id, line_item_id, recorded_by)
       VALUES ($1, $2, 'EXPENSE', '2026-11-15', 'Inventado', 45000, $3, $4, $5, $6, $7)`,
      [randomUUID(), churchId, generalId, cashId, administrationId, lineItemIds[0], userId],
    );
    await q('UPDATE entries SET reconciliation_id = $1', [reconciliationId]);
    await q(`UPDATE reconciliations SET status = 'CLOSED', closed_at = now(), closed_by = $2 WHERE id = $1`, [reconciliationId, userId]);
  });
  return { churchId, titheOfTithesId, administrationId, lineItemIds };
}

const lineItemsOf = (churchId: string) =>
  asApp(churchId, async (client) =>
    (
      await client.query(
        `SELECT id, name, active, kind::text, type::text, ministry_id AS "ministryId", to_fund_id AS "toFundId"
         FROM line_items ORDER BY name`,
      )
    ).rows,
  );

const entriesOf = (churchId: string) =>
  asApp(churchId, async (client) => (await client.query('SELECT * FROM entries ORDER BY id')).rows);

type Church = Awaited<ReturnType<typeof churchWith>>;

const payment = (church: Church, name: string, extra: object = {}) =>
  expect.objectContaining({ name, active: true, kind: 'REGULAR', type: 'PAYMENT', ministryId: church.administrationId, toFundId: null, ...extra });
const titheOfTithes = (church: Church, extra: object = {}) =>
  expect.objectContaining({
    name: 'Diezmo de diezmos',
    active: true,
    kind: 'TITHE_OF_TITHES',
    type: 'TRANSFER',
    ministryId: null,
    toFundId: church.titheOfTithesId,
    ...extra,
  });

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
    .filter((item) => item.isDirectory() && item.name < MIGRATION)
    .map((item) => item.name)
    .sort();
  for (const name of names) await run(TEMPLATE, await migration(name));
}, 60_000);

beforeEach(async () => {
  await app?.end();
  await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH}`);
  await admin.query(`CREATE DATABASE ${SCRATCH} TEMPLATE ${TEMPLATE}`);
  app = new pg.Pool({ connectionString: urlOf(process.env.DATABASE_URL_APP!, SCRATCH), max: 2 });
});

afterAll(async () => {
  await app?.end();
  await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH}`);
  await admin.query(`DROP DATABASE IF EXISTS ${TEMPLATE}`);
  await admin.end();
});

const migrate = async () => run(SCRATCH, await migration(MIGRATION));

describe('the migration of the line items to payments and transfers', () => {
  it('leaves the ones there as payments of Administración and adds the fixed ones to every church', async () => {
    const a = await churchWith('Iglesia A', [{ name: 'Aseo' }, { name: 'Sonido', active: false }]);
    const b = await churchWith('Iglesia B', []);
    const before = await entriesOf(a.churchId);

    await migrate();

    expect(await lineItemsOf(a.churchId)).toEqual([
      payment(a, 'Aseo', { id: a.lineItemIds[0] }),
      titheOfTithes(a),
      payment(a, 'Nómina', { kind: 'PAYROLL' }),
      payment(a, 'Otros gastos', { kind: 'OTHER_EXPENSES' }),
      payment(a, 'Sonido', { id: a.lineItemIds[1], active: false }),
    ]);
    expect(await lineItemsOf(b.churchId)).toEqual([
      titheOfTithes(b),
      payment(b, 'Nómina', { kind: 'PAYROLL' }),
      payment(b, 'Otros gastos', { kind: 'OTHER_EXPENSES' }),
    ]);
    expect(await entriesOf(a.churchId)).toEqual(before);
  });

  it('makes a line item the church already had with that name the fixed one, active again', async () => {
    const a = await churchWith('Iglesia A', [{ name: 'nomina' }, { name: 'OTROS GASTOS', active: false }, { name: 'Diezmo de Diezmos' }]);

    await migrate();

    expect(await lineItemsOf(a.churchId)).toEqual(
      expect.arrayContaining([
        payment(a, 'nomina', { id: a.lineItemIds[0], kind: 'PAYROLL' }),
        payment(a, 'OTROS GASTOS', { id: a.lineItemIds[1], kind: 'OTHER_EXPENSES' }),
        titheOfTithes(a, { id: a.lineItemIds[2], name: 'Diezmo de Diezmos' }),
      ]),
    );
    expect(await lineItemsOf(a.churchId)).toHaveLength(3);
  });

  it('takes as the fixed Diezmo de diezmos the one that has no expenses', async () => {
    // The expense is of the first one.
    const a = await churchWith('Iglesia A', [{ name: 'Aseo' }, { name: 'Diezmo de diezmos', active: false }]);

    await migrate();

    expect(await lineItemsOf(a.churchId)).toEqual(
      expect.arrayContaining([payment(a, 'Aseo'), titheOfTithes(a, { id: a.lineItemIds[1] })]),
    );
    expect(await lineItemsOf(a.churchId)).toHaveLength(4);
  });

  it('leaves a Diezmo de diezmos with expenses as a payment, and adds the fixed one apart', async () => {
    const a = await churchWith('Iglesia A', [{ name: 'Diezmo de diezmos' }]);
    // Its name is taken too: the fixed one goes to the next.
    const b = await churchWith('Iglesia B', [{ name: 'diezmo de diezmos' }, { name: 'Diezmo de diezmos (traslado)' }]);
    const before = await entriesOf(a.churchId);

    await migrate();

    expect(await lineItemsOf(a.churchId)).toEqual(
      expect.arrayContaining([
        payment(a, 'Diezmo de diezmos', { id: a.lineItemIds[0] }),
        titheOfTithes(a, { name: 'Diezmo de diezmos (traslado)' }),
      ]),
    );
    expect(await lineItemsOf(a.churchId)).toHaveLength(4);
    expect(await lineItemsOf(b.churchId)).toEqual(
      expect.arrayContaining([
        payment(b, 'diezmo de diezmos', { id: b.lineItemIds[0] }),
        payment(b, 'Diezmo de diezmos (traslado)', { id: b.lineItemIds[1] }),
        titheOfTithes(b, { name: 'Diezmo de diezmos (traslado 2)' }),
      ]),
    );
    expect(await entriesOf(a.churchId)).toEqual(before);
  });

  it('takes only one of two that differ by an accent, the one written as the fixed one', async () => {
    const a = await churchWith('Iglesia A', [{ name: 'Nomina' }, { name: 'Nómina' }]);

    await migrate();

    expect(await lineItemsOf(a.churchId)).toEqual(
      expect.arrayContaining([
        payment(a, 'Nomina', { id: a.lineItemIds[0] }),
        payment(a, 'Nómina', { id: a.lineItemIds[1], kind: 'PAYROLL' }),
      ]),
    );
  });

  it('lets the app of before still create a line item: it is a payment of Administración', async () => {
    const a = await churchWith('Iglesia A', []);
    await migrate();

    await asApp(a.churchId, (client) =>
      client.query(`INSERT INTO line_items (id, church_id, name) VALUES ($1, $2, 'Aseo')`, [randomUUID(), a.churchId]),
    );

    expect(await lineItemsOf(a.churchId)).toContainEqual(payment(a, 'Aseo'));
  });

  it('keeps in the database what a line item points to', async () => {
    const a = await churchWith('Iglesia A', []);
    const b = await churchWith('Iglesia B', []);
    await migrate();
    const insert = (columns: string, values: unknown[]) =>
      asApp(a.churchId, (client) =>
        client.query(`INSERT INTO line_items (id, church_id, name, ${columns}) VALUES ($1, $2, 'Prueba', $3, $4)`, [
          randomUUID(),
          a.churchId,
          ...values,
        ]),
      );

    // A transfer needs its fund, and a payment has none.
    await expect(insert('type, to_fund_id', ['TRANSFER', null])).rejects.toMatchObject({ code: '23514' });
    await expect(insert('type, to_fund_id', ['PAYMENT', a.titheOfTithesId])).rejects.toMatchObject({ code: '23514' });
    // Nothing of another church.
    await expect(insert('type, to_fund_id', ['TRANSFER', b.titheOfTithesId])).rejects.toMatchObject({ code: '23503' });
    await expect(insert('type, ministry_id', ['PAYMENT', b.administrationId])).rejects.toMatchObject({ code: '23503' });
    // One of each fixed kind, and never deactivated.
    await expect(insert('type, kind', ['PAYMENT', 'PAYROLL'])).rejects.toMatchObject({ code: '23505' });
    await expect(
      asApp(a.churchId, (client) => client.query(`UPDATE line_items SET active = false WHERE kind = 'PAYROLL'`)),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
