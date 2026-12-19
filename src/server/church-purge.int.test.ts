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
