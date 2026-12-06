import { randomUUID } from 'node:crypto';
import pg from 'pg';

/**
 * Helpers for integration tests against a real PostgreSQL 17.
 * DATABASE_URL is the owner of the tables; DATABASE_URL_APP the role the app
 * connects with. Never point them at a database with real data: reset
 * empties every table.
 */

function requireEnv(name: 'DATABASE_URL' | 'DATABASE_URL_APP'): string {
  const value = process.env[name];
  if (!value) throw new Error(`Integration tests need ${name}`);
  return value;
}

export const ownerPool = new pg.Pool({ connectionString: requireEnv('DATABASE_URL'), max: 2 });
export const appPool = new pg.Pool({ connectionString: requireEnv('DATABASE_URL_APP'), max: 2 });

/** Empties every table of the app (TRUNCATE is not filtered by RLS). */
export async function resetDatabase(): Promise<void> {
  const { rows } = await ownerPool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
  );
  if (rows.length === 0) return;
  const tables = rows.map((row) => `"${row.tablename}"`).join(', ');
  await ownerPool.query(`TRUNCATE ${tables} CASCADE`);
}

type Context = { churchId?: string; userId?: string };

/** Runs fn as the app role inside a transaction with the given context. */
export async function asApp<T>(context: Context, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await appPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true), set_config('app.user_id', $2, true)`, [
      context.churchId ?? '',
      context.userId ?? '',
    ]);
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

/** Inserts a church with one treasurer, one fund and one ministry, as the app role. */
export async function insertChurch(name: string) {
  const churchId = randomUUID();
  const userId = randomUUID();
  await appPool.query(
    `INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ($1, $2, $3, false, now(), now())`,
    [userId, `Tesorero ${name}`, `${userId}@ejemplo.test`],
  );
  await asApp({ churchId }, async (client) => {
    await client.query(`INSERT INTO churches (id, name) VALUES ($1, $2)`, [churchId, name]);
    await client.query(`INSERT INTO memberships (id, church_id, user_id, role) VALUES ($1, $2, $3, 'TREASURER')`, [
      randomUUID(),
      churchId,
      userId,
    ]);
    await client.query(`INSERT INTO funds (id, church_id, name) VALUES ($1, $2, $3)`, [randomUUID(), churchId, `Fondo ${name}`]);
    await client.query(`INSERT INTO ministries (id, church_id, name) VALUES ($1, $2, $3)`, [
      randomUUID(),
      churchId,
      `Ministerio ${name}`,
    ]);
  });
  return { churchId, userId };
}
