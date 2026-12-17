import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const MIGRATION = '20261224000000_offering_member';
const SCRATCH = 'alfoli_offering_member_test';

const urlOf = (base: string, database: string) => {
  const url = new URL(base);
  url.pathname = `/${database}`;
  return url.toString();
};

const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const appRole = decodeURIComponent(new URL(process.env.DATABASE_URL_APP!).username);

async function asOwner(sql: string, values?: unknown[]): Promise<Record<string, unknown>[]> {
  const client = new pg.Client({ connectionString: urlOf(process.env.DATABASE_URL!, SCRATCH) });
  await client.connect();
  try {
    return (await client.query(sql, values)).rows ?? [];
  } finally {
    await client.end();
  }
}

const migrate = async (name: string) => asOwner(await readFile(`prisma/migrations/${name}/migration.sql`, 'utf8'));

let app: pg.Pool;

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

type Church = {
  id: string;
  userId: string;
  cashId: string;
  generalId: string;
  templeId: string;
  memberId: string;
  closedId: string;
  ids: Record<string, string>;
};

async function churchOfBefore(name: string): Promise<Church> {
  const church: Church = {
    id: randomUUID(),
    userId: randomUUID(),
    cashId: randomUUID(),
    generalId: randomUUID(),
    templeId: randomUUID(),
    memberId: randomUUID(),
    closedId: randomUUID(),
    ids: {},
  };
  await app.query(
    `INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ($1, 'Tesorero Inventado', $2, false, now(), now())`,
    [church.userId, `${church.userId}@ejemplo.test`],
  );
  await asApp(church.id, async (client) => {
    const q = (sql: string, values: unknown[]) => client.query(sql, values);
    await q('INSERT INTO churches (id, name) VALUES ($1, $2)', [church.id, name]);
    await q(`INSERT INTO memberships (id, church_id, user_id, role) VALUES ($1, $2, $3, 'TREASURER')`, [randomUUID(), church.id, church.userId]);
    await q(`INSERT INTO money_accounts (id, church_id, name, kind, created_at) VALUES ($1, $2, 'Efectivo', 'CASH', '2026-01-01')`, [church.cashId, church.id]);
    await q(`INSERT INTO funds (id, church_id, name, kind) VALUES ($1, $3, 'General', 'GENERAL'), ($2, $3, 'Protemplo', 'REGULAR')`, [
      church.generalId, church.templeId, church.id,
    ]);
    await q(`INSERT INTO members (id, church_id, name, type) VALUES ($1, $2, 'Familia Prueba Inventada', 'FAMILY')`, [church.memberId, church.id]);

    const entry = async (key: string, fields: Record<string, unknown>) => {
      const row: Record<string, unknown> = {
        id: randomUUID(), church_id: church.id, recorded_by: church.userId, concept: 'Inventado', account_id: church.cashId,
        type: 'INCOME', fund_id: church.generalId, date: '2026-11-20', amount: 50000, ...fields,
      };
      const columns = Object.keys(row);
      await q(`INSERT INTO entries (${columns.join(', ')}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(', ')})`, Object.values(row));
      church.ids[key] = row.id as string;
    };
    await q(
      `INSERT INTO reconciliations (id, church_id, fortnight, meeting_date, opened_by, opening) VALUES ($1, $2, '2026-11-15', '2026-11-16', $3, false)`,
      [church.closedId, church.id, church.userId],
    );
    await entry('closedTithe', { income_class: 'TITHE', concept: 'Diezmo', member_id: church.memberId });
    await entry('closedAnonymous', { income_class: 'TITHE', concept: 'Diezmo anónimo', anonymous: true });
    await entry('closedOffering', { income_class: 'OFFERING', concept: 'Ofrenda', amount: 80000 });
    await entry('closedTemple', { fund_id: church.templeId, concept: 'Venta inventada', amount: 20000 });
    await q('UPDATE entries SET reconciliation_id = $1 WHERE reconciliation_id IS NULL', [church.closedId]);
    await q(`INSERT INTO reconciliation_attendees (church_id, reconciliation_id, user_id, name) VALUES ($1, $2, $3, 'Tesorero Inventado')`, [
      church.id, church.closedId, church.userId,
    ]);
    await q(`UPDATE reconciliations SET status = 'CLOSED', closed_at = '2026-11-16T20:00:00Z', closed_by = $2 WHERE id = $1`, [church.closedId, church.userId]);
    await entry('pendingTithe', { income_class: 'TITHE', concept: 'Diezmo', member_id: church.memberId, date: '2026-12-15' });
    await entry('pendingOffering', { income_class: 'OFFERING', concept: 'Ofrenda', date: '2026-12-15', amount: 30000 });
  });
  return church;
}

const income = (church: Church, fields: Record<string, unknown>) =>
  asApp(church.id, (client) => {
    const row: Record<string, unknown> = {
      id: randomUUID(), church_id: church.id, recorded_by: church.userId, concept: 'Inventado', account_id: church.cashId,
      type: 'INCOME', fund_id: church.generalId, date: '2026-12-16', amount: 10000, ...fields,
    };
    const columns = Object.keys(row);
    return client.query(
      `INSERT INTO entries (${columns.join(', ')}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(', ')}) RETURNING id`,
      Object.values(row),
    );
  });

const reverse = (church: Church, originalKey: string, fields: Record<string, unknown>) =>
  income(church, {
    type: 'REVERSAL', amount: originalKey === 'closedTithe' ? 50000 : 10000, concept: 'Anulación: Inventado', reverses_id: church.ids[originalKey], reversal_reason: 'Prueba',
    ...fields,
  });

const reconcile = (church: Church, entryId: string) =>
  asApp(church.id, async (client) => {
    const id = randomUUID();
    await client.query(
      `INSERT INTO reconciliations (id, church_id, fortnight, meeting_date, opened_by, opening) VALUES ($1, $2, '2026-12-15', '2026-12-16', $3, false)`,
      [id, church.id, church.userId],
    );
    await client.query('UPDATE entries SET reconciliation_id = $2 WHERE id = $1', [entryId, id]);
    await client.query(`INSERT INTO reconciliation_attendees (church_id, reconciliation_id, user_id, name) VALUES ($1, $2, $3, 'Tesorero Inventado')`, [
      church.id, id, church.userId,
    ]);
    await client.query(`UPDATE reconciliations SET status = 'CLOSED', closed_at = '2026-12-16T20:00:00Z', closed_by = $2 WHERE id = $1`, [id, church.userId]);
  });

const rowsOf = ({ id }: Church): Promise<Record<string, unknown>[]> =>
  asApp(id, async (client) => (await client.query('SELECT to_jsonb(e) AS row FROM entries e ORDER BY id')).rows.map(({ row }) => row));

const protections = async () => ({
  triggers: await asOwner(
    `SELECT tgname AS name, tgenabled AS enabled, pg_get_triggerdef(oid) AS definition FROM pg_trigger
     WHERE tgrelid = 'entries'::regclass AND NOT tgisinternal ORDER BY tgname`,
  ),
  checks: await asOwner(`SELECT conname AS name, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid = 'entries'::regclass ORDER BY conname`),
  rls: await asOwner(`SELECT relrowsecurity AS enabled, relforcerowsecurity AS forced FROM pg_class WHERE oid = 'entries'::regclass`),
  policies: await asOwner(`SELECT policyname, cmd, qual, with_check FROM pg_policies WHERE tablename = 'entries'`),
  grants: await asOwner(`SELECT relacl::text AS acl FROM pg_class WHERE oid = 'entries'::regclass`),
});

let a: Church;
let b: Church;
let before: { a: Record<string, unknown>[]; b: Record<string, unknown>[]; protections: Awaited<ReturnType<typeof protections>> };
let refusedBefore: unknown;

beforeAll(async () => {
  await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH}`);
  await admin.query(`CREATE DATABASE ${SCRATCH}`);
  await asOwner(
    `GRANT USAGE ON SCHEMA public TO "${appRole}";
     ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "${appRole}";
     ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO "${appRole}";
     CREATE TABLE "_prisma_migrations" (id text);`,
  );
  const names = (await readdir('prisma/migrations', { withFileTypes: true }))
    .filter((item) => item.isDirectory() && item.name < MIGRATION)
    .map((item) => item.name)
    .sort();
  for (const name of names) await migrate(name);

  app = new pg.Pool({ connectionString: urlOf(process.env.DATABASE_URL_APP!, SCRATCH), max: 2 });
  a = await churchOfBefore('Iglesia Inventada A');
  b = await churchOfBefore('Iglesia Inventada B');
  refusedBefore = await income(a, { income_class: 'OFFERING', member_id: a.memberId }).catch((error: Error) => error.message);
  before = { a: await rowsOf(a), b: await rowsOf(b), protections: await protections() };
  await migrate(MIGRATION);
}, 120_000);

afterAll(async () => {
  await app?.end();
  await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH}`);
  await admin.end();
});

describe('the migration of the offering with a member (issue 360)', () => {
  it('started from a base that refused a member on an offering', () => {
    expect(refusedBefore).toContain('only a tithe carries a member');
  });

  it('changes no entry of any church, closed or pending', async () => {
    expect(await rowsOf(a)).toEqual(before.a);
    expect(await rowsOf(b)).toEqual(before.b);
  });

  it('accepts an offering with a member, new or taken by a pending one', async () => {
    await expect(income(a, { income_class: 'OFFERING', member_id: a.memberId })).resolves.toMatchObject({ rowCount: 1 });
    await asApp(a.id, (client) =>
      client.query('UPDATE entries SET member_id = $2 WHERE id = $1', [a.ids.pendingOffering, a.memberId]),
    );
    expect((await rowsOf(a)).find(({ id }) => id === a.ids.pendingOffering)).toMatchObject({ member_id: a.memberId, anonymous: false });
  });

  it('still refuses an anonymous offering, with or without a member', async () => {
    await expect(income(a, { income_class: 'OFFERING', anonymous: true })).rejects.toThrow('only a tithe is anonymous');
    await expect(asApp(a.id, (client) => client.query('UPDATE entries SET anonymous = true WHERE id = $1', [a.ids.pendingOffering]))).rejects.toThrow();
  });

  it('still asks a tithe for its member or the anonymous mark', async () => {
    await expect(income(a, { income_class: 'TITHE' })).rejects.toThrow('a tithe carries its member or is anonymous');
    await expect(income(a, { income_class: 'TITHE', member_id: a.memberId })).resolves.toMatchObject({ rowCount: 1 });
    await expect(income(a, { income_class: 'TITHE', anonymous: true })).resolves.toMatchObject({ rowCount: 1 });
  });

  it('still keeps a member out of an income with no class', async () => {
    await expect(income(a, { fund_id: a.templeId, member_id: a.memberId })).rejects.toThrow('only a tithe or an offering carries a member');
  });

  it('keeps a reversal as the exact inverse of its original, member included', async () => {
    await expect(reverse(a, 'closedTithe', { income_class: 'TITHE' })).rejects.toThrow('a reversal is the inverse of its original');
    await expect(reverse(a, 'closedTithe', { income_class: 'TITHE', member_id: a.memberId })).resolves.toMatchObject({ rowCount: 1 });
  });

  it('copies the member of a reconciled offering into its reversal', async () => {
    const given = await income(b, { income_class: 'OFFERING', member_id: b.memberId });
    b.ids.given = given.rows[0].id as string;
    await reconcile(b, b.ids.given);

    await expect(reverse(b, 'given', { income_class: 'OFFERING' })).rejects.toThrow('a reversal is the inverse of its original');
    await expect(reverse(b, 'given', { income_class: 'OFFERING', member_id: b.memberId })).resolves.toMatchObject({ rowCount: 1 });
  });

  it('leaves RLS forced and every protection as it was, and changes only the rule of the member', async () => {
    const now = await protections();

    expect(now).toEqual(before.protections);
    expect(now.rls).toEqual([{ enabled: true, forced: true }]);
  });

  it('keeps the offering of the previous version of the app as it was: without member', async () => {
    await expect(income(b, { income_class: 'OFFERING' })).resolves.toMatchObject({ rowCount: 1 });
  });

  it('changes nothing when run again', async () => {
    const rows = { a: await rowsOf(a), protections: await protections() };

    await migrate(MIGRATION);

    expect({ a: await rowsOf(a), protections: await protections() }).toEqual(rows);
  });
});
