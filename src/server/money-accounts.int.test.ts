import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch } from '@/test/church';
import { createDb } from './db';

// Cuentas (spec #155, issue #157): where the money is. Every church has the
// account Efectivo and, migrated from the channel Transferencia, «Nequi del
// tesorero».

/** The migration that creates the accounts, run again over churches registered before it. */
const migrate = async () =>
  ownerPool.query(await readFile('prisma/migrations/20261210000000_money_accounts/migration.sql', 'utf8'));

const db = createDb(process.env.DATABASE_URL_APP!);

/** A church registered before the accounts existed: no account of its own. */
async function oldChurch(name: string): Promise<string> {
  const churchId = randomUUID();
  await asApp({ churchId }, (client) => client.query(`INSERT INTO churches (id, name) VALUES ($1, $2)`, [churchId, name]));
  return churchId;
}

const accountsOf = (churchId: string) =>
  asApp({ churchId }, async (client) =>
    (await client.query('SELECT name, kind, active FROM money_accounts ORDER BY name')).rows,
  );

const insertAccount = (churchId: string, name: string, kind: 'CASH' | 'REGULAR' = 'REGULAR') =>
  asApp({ churchId }, (client) =>
    client.query(`INSERT INTO money_accounts (id, church_id, name, kind) VALUES ($1, $2, $3, $4)`, [randomUUID(), churchId, name, kind]),
  );

const BOTH = [
  { name: 'Efectivo', kind: 'CASH', active: true },
  { name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
];

beforeEach(resetDatabase);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

describe('the migration of the accounts', () => {
  it('gives every church that exists its Efectivo and its Nequi del tesorero', async () => {
    const a = await oldChurch('Iglesia A');
    const b = await oldChurch('Iglesia B');

    await migrate();

    expect(await accountsOf(a)).toEqual(BOTH);
    expect(await accountsOf(b)).toEqual(BOTH);
  });

  it('changes nothing when run again, and leaves RLS forced', async () => {
    const a = await oldChurch('Iglesia A');
    await migrate();

    await migrate();

    expect(await accountsOf(a)).toEqual(BOTH);
    const forced = await ownerPool.query(
      `SELECT relrowsecurity AND relforcerowsecurity AS forced FROM pg_class WHERE relname = 'money_accounts'`,
    );
    expect(forced.rows).toEqual([{ forced: true }]);
  });
});

describe('the accounts of a church', () => {
  it('have one Efectivo at most', async () => {
    const { churchId } = await makeChurch(db, 'Iglesia A');

    await expect(insertAccount(churchId, 'Caja menor', 'CASH')).rejects.toThrow(/duplicate key/);
  });

  it('do not repeat a name, whatever the capitals, accents or spaces', async () => {
    const { churchId } = await makeChurch(db, 'Iglesia A');

    await expect(insertAccount(churchId, '  NEQUÍ   del Tesorero ')).rejects.toThrow(/duplicate key/);
    await expect(insertAccount(churchId, 'efectivo')).rejects.toThrow(/duplicate key/);
    await insertAccount(churchId, 'Nequi del pastor');
  });

  it('can repeat the name of an account of another church', async () => {
    const a = await makeChurch(db, 'Iglesia A');
    const b = await makeChurch(db, 'Iglesia B');
    await insertAccount(a.churchId, 'Nequi del pastor');

    await insertAccount(b.churchId, 'Nequi del pastor');

    expect(await accountsOf(b.churchId)).toEqual([BOTH[0], { name: 'Nequi del pastor', kind: 'REGULAR', active: true }, BOTH[1]]);
  });

  it('are not seen nor written by another church', async () => {
    const a = await makeChurch(db, 'Iglesia A');
    const b = await makeChurch(db, 'Iglesia B');

    const fromA = asApp({ churchId: a.churchId }, (client) =>
      client.query(`INSERT INTO money_accounts (id, church_id, name) VALUES ($1, $2, 'Intrusa')`, [randomUUID(), b.churchId]),
    );
    await expect(fromA).rejects.toThrow(/row-level security/);
    const changed = await asApp({ churchId: a.churchId }, async (client) =>
      (await client.query(`UPDATE money_accounts SET name = name || ' cambiada' WHERE church_id = $1`, [b.churchId])).rowCount,
    );
    expect(changed).toBe(0);
    expect(await accountsOf(b.churchId)).toEqual(BOTH);
  });
});
