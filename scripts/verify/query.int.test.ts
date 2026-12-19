import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appPool, insertChurch, ownerPool, resetDatabase } from '@/test/db';
import { runReadOnlyQuery } from './query';

const appUrl = process.env.DATABASE_URL_APP ?? '';

let churchId: string;

beforeAll(async () => {
  await resetDatabase();
  ({ churchId } = await insertChurch('Consulta'));
  await insertChurch('Otra');
});

afterAll(async () => {
  await resetDatabase();
  await Promise.all([ownerPool.end(), appPool.end()]);
});

describe('runReadOnlyQuery', () => {
  it('returns the columns and the rows of a select', async () => {
    const result = await runReadOnlyQuery(appUrl, `SELECT 1 AS one, 'dos' AS two`);

    expect(result).toEqual({ columns: ['one', 'two'], rows: [[1, 'dos']] });
  });

  it('writes a date column as the calendar day, not as a moment in some time zone', async () => {
    const result = await runReadOnlyQuery(appUrl, `SELECT date '2026-12-06' AS day, timestamptz '2026-12-06 10:00+00' AS moment`);

    expect(result.rows[0][0]).toBe('2026-12-06');
    expect(result.rows[0][1]).toBeInstanceOf(Date);
  });

  it('shows only the rows of the church it is told about', async () => {
    const own = await runReadOnlyQuery(appUrl, 'SELECT name FROM churches', { churchId });
    const none = await runReadOnlyQuery(appUrl, 'SELECT name FROM churches');

    expect(own.rows).toEqual([['Consulta']]);
    expect(none.rows).toEqual([]);
  });

  it.each([
    [`INSERT INTO churches (id, name) VALUES (gen_random_uuid(), 'Intrusa')`],
    [`UPDATE churches SET name = 'Cambiada'`],
    [`DELETE FROM churches`],
    [`CREATE TABLE intrusa (id int)`],
  ])('refuses to write: %s', async (sql) => {
    await expect(runReadOnlyQuery(appUrl, sql, { churchId })).rejects.toThrow(/read-only/i);
    const { rows } = await ownerPool.query('SELECT count(*)::int AS n FROM churches');
    expect(rows[0].n).toBe(2);
  });

  it('refuses a second statement that tries to leave the read-only transaction', async () => {
    await expect(runReadOnlyQuery(appUrl, `SELECT 1; COMMIT; DELETE FROM churches`, { churchId })).rejects.toThrow();
    const { rows } = await ownerPool.query('SELECT count(*)::int AS n FROM churches');
    expect(rows[0].n).toBe(2);
  });

  it('refuses a database that is not on this machine, without repeating the password', async () => {
    const error = await runReadOnlyQuery('postgresql://app:hunter2@db.example.com/alfoli', 'SELECT 1').catch((e: Error) => e);

    expect((error as Error).message).toMatch(/no es de esta máquina/);
    expect((error as Error).message).not.toContain('hunter2');
  });
});
