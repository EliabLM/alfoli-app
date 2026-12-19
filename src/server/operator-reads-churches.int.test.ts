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

  it('does not let the owner role change a church it has not entered', async () => {
    const { rowCount } = await ownerPool.query(`UPDATE churches SET name = 'Otra' WHERE name = 'Iglesia A'`);

    expect(rowCount).toBe(0);
  });
});
