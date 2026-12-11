import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { emptyTestDatabase } from './reset';

/**
 * Helpers for integration tests against a real PostgreSQL 17.
 * DATABASE_URL is the owner of the tables; DATABASE_URL_APP the role the app
 * connects with. resetDatabase empties every table, so it refuses any
 * database whose name does not end in _test.
 */

function requireEnv(name: 'DATABASE_URL' | 'DATABASE_URL_APP'): string {
  const value = process.env[name];
  if (!value) throw new Error(`Integration tests need ${name}`);
  return value;
}

export const ownerPool = new pg.Pool({ connectionString: requireEnv('DATABASE_URL'), max: 2 });
export const appPool = new pg.Pool({ connectionString: requireEnv('DATABASE_URL_APP'), max: 2 });

/** Empties every table of the app; only in a database whose name ends in _test. */
export function resetDatabase(): Promise<void> {
  return emptyTestDatabase(ownerPool);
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

/** Inserts a church with one treasurer, its two accounts, one fund with one entry, one ministry, one line item and one audit entry, as the app role. */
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
    const cashId = randomUUID();
    await client.query(
      `INSERT INTO money_accounts (id, church_id, name, kind) VALUES ($1, $3, $4, 'CASH'), ($2, $3, $5, 'REGULAR')`,
      [cashId, randomUUID(), churchId, `Efectivo ${name}`, `Nequi ${name}`],
    );
    const fundId = randomUUID();
    await client.query(`INSERT INTO funds (id, church_id, name) VALUES ($1, $2, $3)`, [fundId, churchId, `Fondo ${name}`]);
    await client.query(
      `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, account_id, recorded_by)
       VALUES ($1, $2, 'INCOME', '2026-12-06', $3, 1000, $4, $5, $6)`,
      [randomUUID(), churchId, `Ingreso ${name}`, fundId, cashId, userId],
    );
    // Administración: the ministry a line item takes by default.
    await client.query(`INSERT INTO ministries (id, church_id, name, kind) VALUES ($1, $2, $3, 'ADMINISTRATION')`, [
      randomUUID(),
      churchId,
      `Ministerio ${name}`,
    ]);
    await client.query(`INSERT INTO line_items (id, church_id, name) VALUES ($1, $2, $3)`, [
      randomUUID(),
      churchId,
      `Rubro ${name}`,
    ]);
    await client.query(
      `INSERT INTO audit_logs (id, church_id, user_id, action, entity, entity_id) VALUES ($1, $2, $3, $4, 'Church', $2)`,
      [randomUUID(), churchId, userId, `test.${name}`],
    );
  });
  return { churchId, userId };
}
