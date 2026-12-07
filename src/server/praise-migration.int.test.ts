import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';

/** The data change of the migration, run again over churches registered before it. */
const migrate = async () =>
  ownerPool.query(await readFile('prisma/migrations/20261208700100_praise_ministry/migration.sql', 'utf8'));

type Row = { name: string; kind?: 'REGULAR' | 'ADMINISTRATION'; active?: boolean };

async function oldChurch(ministries: Row[]): Promise<string> {
  const churchId = randomUUID();
  await asApp({ churchId }, async (client) => {
    await client.query(`INSERT INTO churches (id, name) VALUES ($1, 'Iglesia de antes')`, [churchId]);
    for (const [index, { name, kind = 'REGULAR', active = true }] of ministries.entries()) {
      await client.query(
        `INSERT INTO ministries (id, church_id, name, kind, active, created_at)
         VALUES ($1, $2, $3, $4, $5, timestamptz '2026-12-01' + make_interval(days => $6))`,
        [randomUUID(), churchId, name, kind, active, index],
      );
    }
  });
  return churchId;
}

const ministriesOf = (churchId: string) =>
  asApp({ churchId }, async (client) =>
    (await client.query('SELECT name, kind, active FROM ministries ORDER BY created_at, name')).rows,
  );

beforeEach(resetDatabase);

afterAll(async () => {
  await Promise.all([ownerPool.end(), appPool.end()]);
});

describe('the migration of the ministry of praise', () => {
  it.each(['Alabanza', '  ALABANZAS ', 'Alabánzas'])('marks the ministry called «%s», without creating another', async (name) => {
    const churchId = await oldChurch([{ name }, { name: 'Infantil' }]);

    await migrate();

    expect(await ministriesOf(churchId)).toEqual([
      { name, kind: 'PRAISE', active: true },
      { name: 'Infantil', kind: 'REGULAR', active: true },
    ]);
  });

  it('marks one when there are both names: Alabanzas first', async () => {
    const churchId = await oldChurch([{ name: 'Alabanza' }, { name: 'Alabanzas' }]);

    await migrate();

    expect(await ministriesOf(churchId)).toEqual([
      { name: 'Alabanza', kind: 'REGULAR', active: true },
      { name: 'Alabanzas', kind: 'PRAISE', active: true },
    ]);
  });

  it('reactivates the one it marks: the ministry of praise is never inactive', async () => {
    const churchId = await oldChurch([{ name: 'Alabanzas', active: false }]);

    await migrate();

    expect(await ministriesOf(churchId)).toEqual([{ name: 'Alabanzas', kind: 'PRAISE', active: true }]);
  });

  it('creates it for a church without one, even next to a similar name', async () => {
    const churchId = await oldChurch([{ name: 'Grupo de alabanza' }]);

    await migrate();

    expect(await ministriesOf(churchId)).toEqual([
      { name: 'Grupo de alabanza', kind: 'REGULAR', active: true },
      { name: 'Alabanzas', kind: 'PRAISE', active: true },
    ]);
  });

  it('does not fail when the ministry Administración took the name', async () => {
    const churchId = await oldChurch([{ name: 'Alabanzas', kind: 'ADMINISTRATION' }]);

    await migrate();

    expect(await ministriesOf(churchId)).toEqual([{ name: 'Alabanzas', kind: 'ADMINISTRATION', active: true }]);
  });

  it('changes nothing when run again, also after the treasurer renamed it, and leaves RLS forced', async () => {
    const churchId = await oldChurch([{ name: 'Alabanzas' }]);
    await migrate();
    await asApp({ churchId }, (client) => client.query(`UPDATE ministries SET name = 'Música' WHERE kind = 'PRAISE'`));
    await asApp({ churchId }, (client) =>
      client.query(`INSERT INTO ministries (id, church_id, name) VALUES ($1, $2, 'Alabanzas')`, [randomUUID(), churchId]),
    );
    const before = await ministriesOf(churchId);

    await migrate();

    expect(await ministriesOf(churchId)).toEqual(before);
    const forced = await ownerPool.query(
      `SELECT relname, relforcerowsecurity AS forced FROM pg_class WHERE relname IN ('churches', 'ministries') ORDER BY relname`,
    );
    expect(forced.rows).toEqual([
      { relname: 'churches', forced: true },
      { relname: 'ministries', forced: true },
    ]);
  });
});
