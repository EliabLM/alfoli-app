import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { church, type Church } from '@/test/church';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import { createFund, createLineItem, createMinistry, listFunds, listLineItems, listMinistries, TreasuryError } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await church(db, 'Iglesia A');
  b = await church(db, 'Iglesia B');
});

const tables = [
  { table: 'funds', taken: /^Ya hay un fondo con ese nombre\. Use otro\.$/, create: createFund, list: listFunds },
  { table: 'ministries', taken: /^Ya existe un ministerio con el nombre «.+»\.$/, create: createMinistry, list: listMinistries },
  { table: 'line_items', taken: /^Ya existe un rubro con el nombre «.+»\.$/, create: createLineItem, list: listLineItems },
] as const;

describe.each(tables)('the names of $table', ({ table, taken, create, list }) => {
  it('are unique per church whatever the capitals, in the database itself', async () => {
    const insert = (churchId: string, name: string) =>
      asApp({ churchId }, (client) =>
        client.query(`INSERT INTO ${table} (id, church_id, name) VALUES (gen_random_uuid(), $1, $2)`, [churchId, name]),
      );
    await insert(a.churchId, 'Jóvenes');

    await expect(insert(a.churchId, 'jóvenes')).rejects.toMatchObject({ code: '23505' });
    await expect(insert(b.churchId, 'jóvenes')).resolves.toBeDefined();
  });

  it('show a clear error, not a crash, when two tabs create the same name at once', async () => {
    const attempts = await Promise.allSettled([
      create(db, a.treasurerId, { name: 'Jóvenes' }),
      create(db, a.treasurerId, { name: 'jóvenes' }),
    ]);

    const rejected = attempts.filter((attempt): attempt is PromiseRejectedResult => attempt.status === 'rejected');
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(TreasuryError);
    expect((rejected[0].reason as TreasuryError).errors[0]).toMatch(taken);
    expect((await list(db, a.treasurerId)).filter((item) => item.name.toLowerCase() === 'jóvenes')).toHaveLength(1);
  });
});
