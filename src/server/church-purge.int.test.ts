import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { church as makeChurch, type Church } from '@/test/church';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { fillChurch } from '@/test/full-church';
import { ChurchWithdrawalError, PURGED_TABLES, purgeChurch, reactivateChurch } from './church-withdrawal';
import { createDb } from './db';
import { listFunds, recordIncome } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

const WITHDRAWN_AT = new Date('2027-01-15T15:00:00-05:00');
const DUE = new Date('2027-02-14T09:00:00-05:00');
const EARLY = new Date('2027-02-13T23:00:00-05:00');

let a: Church;
let b: Church;

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

async function inChurch<T = Record<string, unknown>>(churchId: string, sql: string, values: unknown[] = []): Promise<T[]> {
  const client = await ownerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    const { rows } = await client.query(sql, values);
    await client.query('COMMIT');
    return rows;
  } finally {
    client.release();
  }
}

async function churchTables(): Promise<string[]> {
  const { rows } = await ownerPool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'church_id' ORDER BY table_name`,
  );
  return rows.map((row) => row.table_name);
}

async function rowsOf(churchId: string): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of await churchTables()) {
    const [{ n }] = await inChurch<{ n: number }>(churchId, `SELECT count(*)::int AS n FROM "${table}"`);
    counts[table] = n;
  }
  const [{ n }] = await inChurch<{ n: number }>(churchId, `SELECT count(*)::int AS n FROM churches`);
  counts.churches = n;
  return counts;
}

async function withdraw(church: Church, at = WITHDRAWN_AT): Promise<void> {
  await inChurch(church.churchId, `UPDATE churches SET status = 'WITHDRAWN', withdrawn_at = $1`, [at]);
}

async function openSession(userId: string): Promise<void> {
  await ownerPool.query(
    `INSERT INTO sessions (id, expires_at, token, created_at, updated_at, user_id) VALUES ($1, now() + interval '1 day', $2, now(), now(), $3)`,
    [randomUUID(), randomUUID(), userId],
  );
}

async function addMembership(churchId: string, userId: string): Promise<void> {
  await inChurch(churchId, `INSERT INTO memberships (id, church_id, user_id, role) VALUES ($1, $2, $3, 'PASTOR')`, [randomUUID(), churchId, userId]);
}

const usersLeft = async (ids: string[]) => (await ownerPool.query<{ id: string }>(`SELECT id FROM users WHERE id = ANY($1) ORDER BY id`, [ids])).rows.map((row) => row.id);
const countOf = async (table: string, userIds: string[]) =>
  (await ownerPool.query(`SELECT count(*)::int AS n FROM ${table} WHERE user_id = ANY($1)`, [userIds])).rows[0].n as number;
const systemLog = async () =>
  (await ownerPool.query(`SELECT action, entity, entity_id, operator, before, after FROM system_audit_logs WHERE action = 'church.purged' ORDER BY seq`)).rows;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  await fillChurch(db, a, 'Alfa');
  await fillChurch(db, b, 'Beta');
});

describe('refusing to purge', () => {
  it('refuses a church that is active, and deletes nothing', async () => {
    const before = await rowsOf(a.churchId);

    await expect(purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE })).rejects.toThrow('no está retirada');

    expect(await rowsOf(a.churchId)).toEqual(before);
    expect(await systemLog()).toEqual([]);
  });

  it('refuses a church that is still pending', async () => {
    await inChurch(a.churchId, `UPDATE churches SET status = 'PENDING'`);

    await expect(purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE })).rejects.toThrow('no está retirada');
  });

  it('refuses before 30 days after the withdrawal, and says from which day', async () => {
    await withdraw(a);
    const before = await rowsOf(a.churchId);

    await expect(purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: EARLY })).rejects.toThrow('desde el 14 de febrero de 2027');
    await expect(purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: WITHDRAWN_AT })).rejects.toBeInstanceOf(ChurchWithdrawalError);

    expect(await rowsOf(a.churchId)).toEqual(before);
    expect(await systemLog()).toEqual([]);
    expect(await usersLeft([a.treasurerId, a.pastorId])).toHaveLength(2);
  });

  it('refuses a church that was reactivated', async () => {
    await withdraw(a);
    await reactivateChurch(owner, { churchId: a.churchId, operator: 'ops', now: EARLY });

    await expect(purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE })).rejects.toThrow('no está retirada');
  });

  it('refuses a withdrawn church without a withdrawal date', async () => {
    await inChurch(a.churchId, `UPDATE churches SET status = 'WITHDRAWN', withdrawn_at = NULL`);

    await expect(purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE })).rejects.toThrow('fecha de retiro');
  });

  it('asks who does it and knows only churches that exist', async () => {
    await withdraw(a);

    await expect(purgeChurch(owner, { churchId: a.churchId, operator: ' ', now: DUE })).rejects.toBeInstanceOf(ChurchWithdrawalError);
    await expect(purgeChurch(owner, { churchId: 'no-es-un-id', operator: 'eliab', now: DUE })).rejects.toThrow('No hay una iglesia con ese id.');
    await expect(purgeChurch(owner, { churchId: randomUUID(), operator: 'eliab', now: DUE })).rejects.toThrow('No hay una iglesia con ese id.');
  });
});

describe('purging a withdrawn church after 30 days', () => {
  it('leaves no row of the church in any table, its log included, and does not touch the other church', async () => {
    await withdraw(a);
    const otherBefore = await rowsOf(b.churchId);
    const mine = await rowsOf(a.churchId);
    for (const table of await churchTables()) expect(mine[table], table).toBeGreaterThan(0);

    await purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE });

    const after = await rowsOf(a.churchId);
    for (const table of [...(await churchTables()), 'churches']) expect(after[table], table).toBe(0);
    expect(await rowsOf(b.churchId)).toEqual(otherBefore);
    const funds = await listFunds(db, b.treasurerId);
    await expect(
      recordIncome(db, b.treasurerId, { date: '2027-02-15', concept: 'Ofrenda', amount: '10.000', fundId: funds.find((fund) => fund.kind === 'GENERAL')!.id, incomeClass: 'OFFERING', accountId: b.cashId }),
    ).resolves.toBeDefined();
  });

  it('deletes the users that have no other church, with their sessions, accounts and email', async () => {
    await withdraw(a);
    await openSession(a.treasurerId);
    await openSession(a.pastorId);
    await ownerPool.query(`INSERT INTO verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES ($1, $2, 'x', now() + interval '1 day', now(), now())`, [
      randomUUID(),
      'pastor-iglesia-a@ejemplo.test',
    ]);
    const gone = [a.treasurerId, a.pastorId];

    await purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE });

    expect(await usersLeft(gone)).toEqual([]);
    expect(await countOf('sessions', gone)).toBe(0);
    expect(await countOf('accounts', gone)).toBe(0);
    const left = await ownerPool.query(`SELECT 1 FROM users WHERE email LIKE '%iglesia-a@ejemplo.test'`);
    expect(left.rowCount).toBe(0);
    expect((await ownerPool.query(`SELECT 1 FROM verifications WHERE identifier = 'pastor-iglesia-a@ejemplo.test'`)).rowCount).toBe(0);
  });

  it('keeps a user who also belongs to another church, with their session and their place there', async () => {
    await addMembership(b.churchId, a.pastorId);
    await withdraw(a);
    await openSession(a.pastorId);

    await purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE });

    expect(await usersLeft([a.pastorId, a.treasurerId])).toEqual([a.pastorId]);
    expect(await countOf('sessions', [a.pastorId])).toBe(1);
    expect(await countOf('accounts', [b.treasurerId])).toBeGreaterThan(0);
    const team = await inChurch<{ user_id: string }>(b.churchId, `SELECT user_id FROM memberships ORDER BY user_id`);
    expect(team.map((row) => row.user_id)).toContain(a.pastorId);
  });

  it('never deletes the system user', async () => {
    await withdraw(a);
    await ownerPool.query(`INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ('system', 'Sistema', 'sistema@alfoli.invalid', false, now(), now()) ON CONFLICT DO NOTHING`);
    await inChurch(a.churchId, `INSERT INTO audit_logs (id, church_id, user_id, action, entity, entity_id) VALUES ($1, $2, 'system', 'church.withdrawn', 'Church', $2)`, [randomUUID(), a.churchId]);

    await purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE });

    expect(await usersLeft(['system'])).toEqual(['system']);
  });

  it('records it in the log of the system, which has no church, with who did it', async () => {
    await withdraw(a);
    const columns = await ownerPool.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'system_audit_logs'`);
    expect(columns.rows.map((row) => row.column_name)).not.toContain('church_id');

    const { users } = await purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE });

    const [entry] = await systemLog();
    expect(entry).toMatchObject({ action: 'church.purged', entity: 'Church', entity_id: a.churchId, operator: 'eliab', before: { status: 'WITHDRAWN' } });
    expect(entry.after).toMatchObject({ churchId: a.churchId, users });
    expect(users).toBe(2);
    expect(JSON.stringify(entry)).not.toMatch(/ejemplo\.test|Iglesia A/);
  });

  it('puts back every trigger that guards the closed meetings and the reversals', async () => {
    await withdraw(a);

    await purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE });

    const { rows } = await ownerPool.query(`SELECT c.relname AS "table", t.tgname AS name, t.tgenabled::text AS enabled FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE NOT t.tgisinternal AND t.tgenabled <> 'O'`);
    expect(rows).toEqual([]);
    const { rows: guards } = await ownerPool.query(`SELECT 1 FROM pg_trigger WHERE tgname = 'entries_reconciled_frozen' AND tgenabled = 'O'`);
    expect(guards).toHaveLength(1);
  });

  it('cannot be run twice', async () => {
    await withdraw(a);
    await purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE });

    await expect(purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE })).rejects.toThrow('No hay una iglesia con ese id.');
    expect(await systemLog()).toHaveLength(1);
  });

  it('is one transaction: if the last write fails, every row and user is still there', async () => {
    await withdraw(a);
    const before = await rowsOf(a.churchId);
    await ownerPool.query(`CREATE FUNCTION purge_fails() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'purge failed on purpose'; END $$`);
    await ownerPool.query(`CREATE TRIGGER purge_fails BEFORE INSERT ON system_audit_logs FOR EACH ROW EXECUTE FUNCTION purge_fails()`);
    try {
      await expect(purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE })).rejects.toThrow('purge failed on purpose');
    } finally {
      await ownerPool.query(`DROP TRIGGER purge_fails ON system_audit_logs`);
      await ownerPool.query(`DROP FUNCTION purge_fails()`);
    }

    expect(await rowsOf(a.churchId)).toEqual(before);
    expect(await usersLeft([a.treasurerId, a.pastorId])).toHaveLength(2);
    expect(await systemLog()).toEqual([]);
    const triggers = await ownerPool.query(`SELECT tgenabled FROM pg_trigger WHERE tgname = 'entries_reconciled_frozen'`);
    expect(triggers.rows).toEqual([{ tgenabled: 'O' }]);
  });
});

describe('the log of a church stays append-only for the app', () => {
  it('lets the app role neither update nor delete it, before and after a purge', async () => {
    await withdraw(a);
    await purgeChurch(owner, { churchId: a.churchId, operator: 'eliab', now: DUE });

    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.church_id', $1, true)`, [b.churchId]);
      await expect(client.query(`DELETE FROM audit_logs`)).rejects.toThrow(/permission denied/);
      await client.query('ROLLBACK');
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.church_id', $1, true)`, [b.churchId]);
      await expect(client.query(`UPDATE audit_logs SET action = 'x'`)).rejects.toThrow(/permission denied/);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});

describe('the tables the purge deletes', () => {
  it('are every table of the schema that has church_id, so a new table cannot be forgotten', async () => {
    expect([...PURGED_TABLES].sort()).toEqual(await churchTables());
  });
});
