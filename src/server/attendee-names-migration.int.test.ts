import { readFile } from 'node:fs/promises';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { closeReconciliation, openReconciliation } from './treasury';

const migrate = async () =>
  ownerPool.query(await readFile('prisma/migrations/20261208900000_attendee_names/migration.sql', 'utf8'));

const withoutNames = () => ownerPool.query('ALTER TABLE reconciliation_attendees DROP COLUMN IF EXISTS name');

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;

async function closedMeeting(church: Church, instant: string): Promise<string> {
  const { id } = await openReconciliation(db, church.treasurerId, new Date(instant));
  await closeReconciliation(db, church.treasurerId, { reconciliationId: id, attendeeIds: [church.treasurerId, church.pastorId] });
  return id;
}

const attendees = ({ churchId }: Church) =>
  asApp({ churchId }, async (client) =>
    (await client.query('SELECT reconciliation_id AS "reconciliationId", name FROM reconciliation_attendees ORDER BY name, reconciliation_id'))
      .rows,
  );

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
});

afterAll(async () => {
  await migrate().catch(() => undefined);
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

describe('the migration of the names of the attendees', () => {
  it('fills the minutes already closed with the name each attendee has now, in every church', async () => {
    const first = await closedMeeting(a, '2026-11-22T20:00:00Z');
    const second = await closedMeeting(a, '2026-12-06T20:00:00Z');
    const other = await closedMeeting(b, '2026-12-06T20:00:00Z');
    await withoutNames();
    await appPool.query('UPDATE users SET name = $2 WHERE id = $1', [a.pastorId, 'Pastora Inventada']);

    await migrate();

    const [one, two] = [first, second].sort();
    expect(await attendees(a)).toEqual([
      { reconciliationId: one, name: 'Pastora Inventada' },
      { reconciliationId: two, name: 'Pastora Inventada' },
      { reconciliationId: one, name: 'Tesorero Iglesia A' },
      { reconciliationId: two, name: 'Tesorero Iglesia A' },
    ]);
    expect(await attendees(b)).toEqual([
      { reconciliationId: other, name: 'Pastor Iglesia B' },
      { reconciliationId: other, name: 'Tesorero Iglesia B' },
    ]);
  });

  it('leaves the name required, without deleting any attendee', async () => {
    await closedMeeting(a, '2026-12-06T20:00:00Z');
    await withoutNames();

    await migrate();

    const column = await ownerPool.query(
      `SELECT is_nullable FROM information_schema.columns WHERE table_name = 'reconciliation_attendees' AND column_name = 'name'`,
    );
    expect(column.rows).toEqual([{ is_nullable: 'NO' }]);
    expect(await attendees(a)).toHaveLength(2);
  });

  it('changes nothing when run again, and leaves RLS forced and the closed minutes frozen', async () => {
    await closedMeeting(a, '2026-12-06T20:00:00Z');
    await withoutNames();
    await migrate();
    const before = await attendees(a);

    await migrate();

    expect(await attendees(a)).toEqual(before);
    const forced = await ownerPool.query(
      `SELECT relforcerowsecurity AS forced FROM pg_class WHERE relname = 'reconciliation_attendees'`,
    );
    expect(forced.rows).toEqual([{ forced: true }]);
    await expect(
      asApp({ churchId: a.churchId }, (client) => client.query(`UPDATE reconciliation_attendees SET name = 'Otro nombre'`)),
    ).rejects.toThrow('its attendees do not change');
  });
});
