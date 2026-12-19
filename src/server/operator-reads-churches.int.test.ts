import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, insertChurch, ownerPool, resetDatabase } from '@/test/db';

afterAll(async () => {
  await Promise.all([ownerPool.end(), appPool.end()]);
});

beforeEach(async () => {
  await resetDatabase();
  await insertChurch('Iglesia A');
  await insertChurch('Iglesia B');
});

describe('who can list every church', () => {
  it('lets the owner role read all of them without entering one', async () => {
    const { rows } = await ownerPool.query(`SELECT name FROM churches ORDER BY name`);

    expect(rows.map((row) => row.name)).toEqual(['Iglesia A', 'Iglesia B']);
  });

  it('keeps the app role from seeing any church until it enters one', async () => {
    const { rows } = await appPool.query(`SELECT name FROM churches`);

    expect(rows).toEqual([]);
  });

  it('shows the owner role only the church it entered, as before', async () => {
    const client = await ownerPool.connect();
    try {
      await client.query('BEGIN');
      const { rows: all } = await client.query(`SELECT id FROM churches ORDER BY name LIMIT 1`);
      await client.query(`SELECT set_config('app.church_id', $1, true)`, [all[0].id]);
      const { rows } = await client.query(`SELECT name FROM churches`);
      await client.query('COMMIT');

      expect(rows).toEqual([{ name: 'Iglesia A' }]);
    } finally {
      client.release();
    }
  });

  it('does not let the owner role change a church it has not entered', async () => {
    const { rowCount } = await ownerPool.query(`UPDATE churches SET name = 'Otra' WHERE name = 'Iglesia A'`);

    expect(rowCount).toBe(0);
  });
});
