import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { fortnightOf } from '@/domain/reconciliation';
import { createDb } from './db';

/** The data change of the migration, run again over opening balances closed before it. */
const migrate = async () =>
  ownerPool.query(await readFile('prisma/migrations/20261208800000_opening_fortnight/migration.sql', 'utf8'));

const db = createDb(process.env.DATABASE_URL_APP!);
/** The fortnight the app gave before: the one of the day the balances were loaded. */
const LOADED = '2026-12-31';

/** An opening reconciliation as the app left it before, with a balance of each date given. */
async function oldOpening(church: Church, dates: string[], close = true): Promise<void> {
  const { churchId, treasurerId } = church;
  const id = randomUUID();
  await asApp({ churchId }, async (client) => {
    await client.query(
      `INSERT INTO reconciliations (id, church_id, fortnight, meeting_date, opened_by, opening)
       VALUES ($1, $2, $3, '2027-01-03', $4, true)`,
      [id, churchId, LOADED, treasurerId],
    );
    const funds = (await client.query('SELECT id FROM funds ORDER BY name')).rows;
    for (const [index, date] of dates.entries()) {
      await client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, account_id, recorded_by)
         VALUES ($1, $2, 'OPENING_BALANCE', $3, 'Saldo inicial', 1000, $4, (SELECT id FROM money_accounts WHERE kind = 'CASH'), $5)`,
        [randomUUID(), churchId, date, funds[index].id, treasurerId],
      );
    }
    if (!close) return;
    await client.query('UPDATE entries SET reconciliation_id = $1', [id]);
    await client.query(`UPDATE reconciliations SET status = 'CLOSED', closed_at = now(), closed_by = $2 WHERE id = $1`, [
      id,
      treasurerId,
    ]);
  });
}

const fortnightsOf = ({ churchId }: Church) =>
  asApp({ churchId }, async (client) =>
    (await client.query('SELECT fortnight::text FROM reconciliations')).rows.map((row) => row.fortnight),
  );

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

describe('the migration of the fortnight of the opening balances', () => {
  // Both halves of a month and a change of year, as the domain names them.
  it.each(['2026-10-05', '2026-10-15', '2026-10-16', '2026-10-31', '2027-01-03', '2026-03-01'])(
    'names a closed one with balances of %s as the domain does',
    async (date) => {
      await oldOpening(a, [date]);

      await migrate();

      expect(await fortnightsOf(a)).toEqual([fortnightOf(date)]);
    },
  );

  it('takes the latest date, and each church its own', async () => {
    await oldOpening(a, ['2026-10-05', '2026-10-20']);
    await oldOpening(b, ['2026-11-20']);

    await migrate();

    expect(await fortnightsOf(a)).toEqual(['2026-10-15']);
    expect(await fortnightsOf(b)).toEqual(['2026-11-15']);
  });

  it('leaves alone an open one, which is named when it closes, and one without balances', async () => {
    await oldOpening(a, ['2026-10-05'], false);
    await oldOpening(b, []);

    await migrate();

    expect(await fortnightsOf(a)).toEqual([LOADED]);
    expect(await fortnightsOf(b)).toEqual([LOADED]);
  });

  it('changes nothing when run again, and leaves RLS forced and the closed ones frozen', async () => {
    await oldOpening(a, ['2026-10-05']);
    await migrate();

    await migrate();

    expect(await fortnightsOf(a)).toEqual(['2026-09-30']);
    const forced = await ownerPool.query(
      `SELECT relname, relforcerowsecurity AS forced FROM pg_class WHERE relname IN ('entries', 'reconciliations') ORDER BY relname`,
    );
    expect(forced.rows).toEqual([
      { relname: 'entries', forced: true },
      { relname: 'reconciliations', forced: true },
    ]);
    await expect(
      asApp({ churchId: a.churchId }, (client) => client.query(`UPDATE reconciliations SET fortnight = '2026-12-31'`)),
    ).rejects.toThrow('never reopened');
  });
});
