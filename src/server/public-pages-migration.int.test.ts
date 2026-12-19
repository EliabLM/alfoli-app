import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isPublicChurchId } from '@/domain/public-pages';

const MIGRATION = '20261229000000_public_pages';
const SCRATCH = 'alfoli_public_pages_test';

const urlOf = (base: string, database: string) => {
  const url = new URL(base);
  url.pathname = `/${database}`;
  return url.toString();
};

const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const appRole = decodeURIComponent(new URL(process.env.DATABASE_URL_APP!).username);

async function asOwner(sql: string, values?: unknown[], churchId = ''): Promise<Record<string, unknown>[]> {
  const client = new pg.Client({ connectionString: urlOf(process.env.DATABASE_URL!, SCRATCH) });
  await client.connect();
  try {
    if (!churchId) return (await client.query(sql, values)).rows ?? [];
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    const rows = (await client.query(sql, values)).rows ?? [];
    await client.query('COMMIT');
    return rows;
  } finally {
    await client.end();
  }
}

const migrate = async (name: string) => asOwner(await readFile(`prisma/migrations/${name}/migration.sql`, 'utf8'));

let app: pg.Pool;
const before = [randomUUID(), randomUUID(), randomUUID()];

async function insertBefore(churchId: string, name: string): Promise<void> {
  const client = await app.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    await client.query(`INSERT INTO churches (id, name) VALUES ($1, $2)`, [churchId, name]);
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

type Row = { id: string; name: string; status: string; public_id: string; legend_downloaded_at: Date | null };

const rowOf = async (id: string) =>
  (await asOwner(`SELECT id, name, status::text, public_id, legend_downloaded_at FROM churches WHERE id = $1`, [id], id))[0] as Row;

const publicIds = async (ids: string[] = before): Promise<Row[]> => Promise.all(ids.map(rowOf));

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
  await Promise.all(before.map((id, index) => insertBefore(id, `Iglesia Inventada ${index}`)));
  await migrate(MIGRATION);
}, 120_000);

afterAll(async () => {
  await app?.end();
  await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH}`);
  await admin.end();
});

describe('the migration of the public pages (issue 375)', () => {
  it('gives every church that already existed a short identifier, all different', async () => {
    const rows = await publicIds();
    expect(rows.every((row) => isPublicChurchId(row.public_id))).toBe(true);
    expect(new Set(rows.map((row) => row.public_id)).size).toBe(before.length);
  });

  it('changes nothing else of those churches', async () => {
    expect((await publicIds()).map(({ name, status, legend_downloaded_at }) => ({ name, status, legend_downloaded_at }))).toEqual(
      before.map((_, index) => ({ name: `Iglesia Inventada ${index}`, status: 'ACTIVE', legend_downloaded_at: null })),
    );
  });

  it('keeps the previous version of the app inserting churches without the new column', async () => {
    const churchId = randomUUID();
    await insertBefore(churchId, 'Iglesia Posterior');
    expect(isPublicChurchId((await rowOf(churchId)).public_id)).toBe(true);
  });

  it('refuses two churches with the same identifier and an identifier that is not well formed', async () => {
    const [first, second] = await publicIds();
    await expect(asOwner(`UPDATE churches SET public_id = $1 WHERE id = $2`, [first.public_id, second.id], second.id)).rejects.toThrow();
    await expect(asOwner(`UPDATE churches SET public_id = 'Short' WHERE id = $1`, [first.id], first.id)).rejects.toThrow();
  });
});
