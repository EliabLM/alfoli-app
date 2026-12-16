import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { followingFortnight, OPENING_TITLE, proposedTitle } from '@/domain/reconciliation';

const MIGRATION = '20261222000000_reconciliation_title';
const SCRATCH = 'alfoli_reconciliation_titles_test';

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

type Church = { id: string; userId: string };
type Old = { fortnight: string; opening?: boolean; open?: boolean };

async function churchOfBefore(name: string, reconciliations: Old[]): Promise<Church> {
  const church = { id: randomUUID(), userId: randomUUID() };
  await app.query(
    `INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ($1, 'Tesorero Inventado', $2, false, now(), now())`,
    [church.userId, `${church.userId}@ejemplo.test`],
  );
  await asApp(church.id, async (client) => {
    await client.query('INSERT INTO churches (id, name) VALUES ($1, $2)', [church.id, name]);
    await client.query(`INSERT INTO memberships (id, church_id, user_id, role) VALUES ($1, $2, $3, 'TREASURER')`, [
      randomUUID(), church.id, church.userId,
    ]);
  });
  for (const old of reconciliations) await openAsBefore(church, old);
  return church;
}

async function openAsBefore({ id: churchId, userId }: Church, { fortnight, opening = false, open = false }: Old): Promise<string> {
  const id = randomUUID();
  await asApp(churchId, async (client) => {
    await client.query(
      `INSERT INTO reconciliations (id, church_id, fortnight, meeting_date, opened_by, opened_at, opening) VALUES ($1, $2, $3, $3::date + 4, $4, $3::date + 4, $5)`,
      [id, churchId, fortnight, userId, opening],
    );
    if (open) return;
    await client.query(`UPDATE reconciliations SET status = 'CLOSED', closed_at = opened_at, closed_by = $2 WHERE id = $1`, [id, userId]);
  });
  return id;
}

const rowsOf = ({ id }: Church): Promise<Record<string, unknown>[]> =>
  asApp(id, async (client) =>
    (await client.query('SELECT to_jsonb(r) AS row FROM reconciliations r ORDER BY fortnight, opening DESC')).rows.map(({ row }) => row),
  );

const titlesOf = async (church: Church) => (await rowsOf(church)).map(({ title }) => title);

const protections = async () => ({
  triggers: await asOwner(
    `SELECT tgname AS name, tgenabled AS enabled, pg_get_triggerdef(oid) AS definition FROM pg_trigger
     WHERE tgrelid = 'reconciliations'::regclass AND NOT tgisinternal ORDER BY tgname`,
  ),
  rls: await asOwner(`SELECT relrowsecurity AS enabled, relforcerowsecurity AS forced FROM pg_class WHERE oid = 'reconciliations'::regclass`),
  policies: await asOwner(`SELECT policyname, cmd, qual, with_check FROM pg_policies WHERE tablename = 'reconciliations'`),
  grants: await asOwner(`SELECT relacl::text AS acl FROM pg_class WHERE oid = 'reconciliations'::regclass`),
});

const CLOSED = ['2026-10-31', '2026-11-30', '2026-12-15', '2026-12-31', '2027-02-28', '2028-02-29'];

let a: Church;
let b: Church;
let before: { a: Record<string, unknown>[]; b: Record<string, unknown>[]; protections: Awaited<ReturnType<typeof protections>> };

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
  a = await churchOfBefore('Iglesia Inventada A', [
    { fortnight: '2026-10-31', opening: true },
    ...CLOSED.map((fortnight) => ({ fortnight })),
    { fortnight: '2028-03-15', open: true },
  ]);
  b = await churchOfBefore('Iglesia Inventada B', [{ fortnight: '2026-11-15' }]);
  before = { a: await rowsOf(a), b: await rowsOf(b), protections: await protections() };
  await migrate(MIGRATION);
}, 120_000);

afterAll(async () => {
  await app?.end();
  await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH}`);
  await admin.end();
});

describe('the migration of the reconciliation titles (issue 331)', () => {
  it('gives every one of every church, closed or open, the title the domain proposes', async () => {
    expect(await titlesOf(a)).toEqual([OPENING_TITLE, ...CLOSED.map(proposedTitle), 'Quincena del 15-mar-2028']);
    expect(await titlesOf(b)).toEqual(['Quincena del 15-nov-2026']);
  });

  it('changes nothing else in the reconciliations', async () => {
    const withoutTitle = (rows: Record<string, unknown>[]) =>
      rows.map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => column !== 'title')));

    expect(withoutTitle(await rowsOf(a))).toEqual(before.a);
    expect(withoutTitle(await rowsOf(b))).toEqual(before.b);
  });

  it('writes the titles as the domain does, for every fortnight from 2024 to 2032', async () => {
    const fortnights: string[] = [];
    for (let next = '2023-12-31'; next < '2033-01-01'; next = followingFortnight(next)) fortnights.push(next);

    const rows = await asOwner(
      `SELECT reconciliation_title(false, fortnight) AS title, reconciliation_title(true, fortnight) AS opening
       FROM unnest($1::date[]) WITH ORDINALITY AS given(fortnight, position) ORDER BY position`,
      [fortnights],
    );

    expect(rows).toHaveLength(217);
    expect(rows.map(({ title }) => title)).toEqual(fortnights.map(proposedTitle));
    expect([...new Set(rows.map(({ opening }) => opening))]).toEqual([OPENING_TITLE]);
  });

  it('leaves RLS forced and every protection as it was, and only adds the trigger of the title', async () => {
    const now = await protections();

    expect(now.triggers.filter(({ name }) => name !== 'reconciliations_title')).toEqual(before.protections.triggers);
    expect(now.triggers.find(({ name }) => name === 'reconciliations_title')).toMatchObject({ enabled: 'O' });
    expect({ ...now, triggers: [] }).toEqual({ ...before.protections, triggers: [] });
    expect(now.rls).toEqual([{ enabled: true, forced: true }]);
    expect(await asOwner('SELECT id FROM reconciliations')).toEqual([]);
  });

  it('keeps a closed one frozen, its title too', async () => {
    await expect(
      asApp(b.id, (client) => client.query(`UPDATE reconciliations SET title = 'Otro título'`)),
    ).rejects.toThrow('never reopened');
    expect(await titlesOf(b)).toEqual(['Quincena del 15-nov-2026']);
  });

  it('lets the previous version of the app open, which sends no title, and still names the reconciliation', async () => {
    const regular = await churchOfBefore('Iglesia Inventada C', [{ fortnight: '2026-12-15', open: true }]);
    const opening = await churchOfBefore('Iglesia Inventada D', [{ fortnight: '2026-12-15', opening: true, open: true }]);

    expect(await titlesOf(regular)).toEqual(['Quincena del 15-dic-2026']);
    expect(await titlesOf(opening)).toEqual([OPENING_TITLE]);
  });

  it('keeps the title the app sends, and never leaves one without a title', async () => {
    const church = await churchOfBefore('Iglesia Inventada E', []);
    await asApp(church.id, (client) =>
      client.query(
        `INSERT INTO reconciliations (id, church_id, fortnight, meeting_date, opened_by, title) VALUES ($1, $2, '2026-12-15', '2026-12-20', $3, 'Reunión inventada')`,
        [randomUUID(), church.id, church.userId],
      ),
    );

    expect(await titlesOf(church)).toEqual(['Reunión inventada']);
    await expect(asApp(church.id, (client) => client.query('UPDATE reconciliations SET title = NULL'))).rejects.toThrow('not-null');
  });

  it('changes nothing when run again', async () => {
    const rows = { a: await rowsOf(a), protections: await protections() };

    await migrate(MIGRATION);

    expect({ a: await rowsOf(a), protections: await protections() }).toEqual(rows);
  });
});
