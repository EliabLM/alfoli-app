import { randomUUID } from 'node:crypto';
import { chmod, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { church as makeChurch, type Church } from '@/test/church';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { ChurchWithdrawalError, reactivateChurch, WITHDRAWAL_DIR_VARIABLE, withdrawalDirectoryFrom, withdrawChurch } from './church-withdrawal';
import { createDb } from './db';
import { createMember, createMoneyAccount, NotAllowedError } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

const NOW = new Date('2027-01-15T15:00:00-05:00');

let a: Church;
let b: Church;
let scratch: string;
let directory: string;

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  scratch = await mkdtemp(path.join(tmpdir(), 'alfoli-withdrawal-'));
  directory = path.join(scratch, 'retiros');
});

afterEach(async () => {
  await rm(scratch, { recursive: true, force: true });
});

async function inChurch<T = Record<string, unknown>>(churchId: string, sql: string): Promise<T[]> {
  const client = await ownerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    const { rows } = await client.query(sql);
    await client.query('COMMIT');
    return rows;
  } finally {
    client.release();
  }
}

const systemLog = async (action: string) =>
  (await ownerPool.query(`SELECT action, entity, entity_id, operator, before, after FROM system_audit_logs WHERE action = $1 ORDER BY seq`, [action])).rows;

async function openSession(userId: string): Promise<void> {
  await ownerPool.query(
    `INSERT INTO sessions (id, expires_at, token, created_at, updated_at, user_id) VALUES ($1, now() + interval '1 day', $2, now(), now(), $3)`,
    [randomUUID(), randomUUID(), userId],
  );
}

const sessionsOf = async (userId: string) => (await ownerPool.query(`SELECT 1 FROM sessions WHERE user_id = $1`, [userId])).rowCount;

describe('the directory of the Excel files', () => {
  it('is read from the environment variable', () => {
    expect(withdrawalDirectoryFrom({ [WITHDRAWAL_DIR_VARIABLE]: '/var/lib/alfoli/retiros' })).toBe('/var/lib/alfoli/retiros');
  });

  it('is required, and says which variable is missing', () => {
    expect(() => withdrawalDirectoryFrom({})).toThrow(WITHDRAWAL_DIR_VARIABLE);
    expect(() => withdrawalDirectoryFrom({ [WITHDRAWAL_DIR_VARIABLE]: '   ' })).toThrow(ChurchWithdrawalError);
  });
});

describe('withdrawing a church', () => {
  it('marks it withdrawn with its date and says when its data is deleted', async () => {
    const result = await withdrawChurch(owner, { churchId: a.churchId, operator: 'eliab', directory, now: NOW });

    expect(result.purgeOn).toBe('2027-02-14');
    const [row] = await inChurch(a.churchId, `SELECT status::text, withdrawn_at FROM churches`);
    expect(row.status).toBe('WITHDRAWN');
    expect((row.withdrawn_at as Date).toISOString()).toBe(NOW.toISOString());
  });

  it('leaves it in the log of the church, by the system user, and in the log of the system', async () => {
    await withdrawChurch(owner, { churchId: a.churchId, operator: 'eliab', directory, now: NOW });

    const [entry] = await inChurch(a.churchId, `SELECT user_id, action, entity, entity_id, before, after FROM audit_logs WHERE action = 'church.withdrawn'`);
    expect(entry).toEqual({
      user_id: 'system',
      action: 'church.withdrawn',
      entity: 'Church',
      entity_id: a.churchId,
      before: { status: 'ACTIVE' },
      after: { status: 'WITHDRAWN', operator: 'eliab' },
    });
    expect(await systemLog('church.withdrawn')).toEqual([
      { action: 'church.withdrawn', entity: 'Church', entity_id: a.churchId, operator: 'eliab', before: { status: 'ACTIVE' }, after: { status: 'WITHDRAWN', churchId: a.churchId } },
    ]);
  });

  it('writes the whole book in an Excel file that only the owner of the process reads', async () => {
    await createMember(db, a.treasurerId, { name: 'Familia Ejemplo Alfa', type: 'FAMILY' });
    await createMember(db, b.treasurerId, { name: 'Familia Ejemplo Beta', type: 'FAMILY' });

    const { filePath } = await withdrawChurch(owner, { churchId: a.churchId, operator: 'eliab', directory, now: NOW });

    expect(path.dirname(filePath)).toBe(directory);
    expect(path.basename(filePath)).toBe(`${a.churchId}-2027-01-15.xlsx`);
    expect((await stat(filePath)).mode & 0o777).toBe(0o600);
    expect((await stat(directory)).mode & 0o777).toBe(0o700);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load((await readFile(filePath)) as unknown as ArrayBuffer);
    const text = book.worksheets.flatMap((sheet) => {
      const cells: unknown[] = [];
      sheet.eachRow((row) => cells.push(...(row.values as unknown[])));
      return cells;
    });
    expect(text).toContain('Familia Ejemplo Alfa');
    expect(text).not.toContain('Familia Ejemplo Beta');
    expect(text.some((cell) => typeof cell === 'string' && cell.includes('etiró la iglesia'))).toBe(true);
  });

  it('tightens a directory that already exists with looser permissions', async () => {
    await withdrawChurch(owner, { churchId: a.churchId, operator: 'eliab', directory, now: NOW });
    await chmod(directory, 0o755);

    await withdrawChurch(owner, { churchId: b.churchId, operator: 'eliab', directory, now: NOW });

    expect((await stat(directory)).mode & 0o777).toBe(0o700);
  });

  it('keeps no user of the church inside: they cannot write and their sessions are closed', async () => {
    await openSession(a.treasurerId);
    await openSession(a.pastorId);
    await openSession(b.treasurerId);

    await withdrawChurch(owner, { churchId: a.churchId, operator: 'eliab', directory, now: NOW });

    await expect(createMoneyAccount(db, a.treasurerId, { name: 'Banco de prueba' })).rejects.toBeInstanceOf(NotAllowedError);
    await expect(createMoneyAccount(db, a.treasurerId, { name: 'Banco de prueba' })).rejects.toThrow('Esta iglesia ya no usa Alfolí.');
    expect(await sessionsOf(a.treasurerId)).toBe(0);
    expect(await sessionsOf(a.pastorId)).toBe(0);
    expect(await sessionsOf(b.treasurerId)).toBe(1);
  });

  it('keeps the session of a user who also belongs to another church', async () => {
    await ownerPool.query(`INSERT INTO sessions (id, expires_at, token, created_at, updated_at, user_id) SELECT $1, now() + interval '1 day', $2, now(), now(), $3`, [randomUUID(), randomUUID(), a.pastorId]);
    const client = await ownerPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.church_id', $1, true)`, [b.churchId]);
      await client.query(`INSERT INTO memberships (id, church_id, user_id, role) VALUES ($1, $2, $3, 'PASTOR')`, [randomUUID(), b.churchId, a.pastorId]);
      await client.query('COMMIT');
    } finally {
      client.release();
    }

    await withdrawChurch(owner, { churchId: a.churchId, operator: 'eliab', directory, now: NOW });

    expect(await sessionsOf(a.pastorId)).toBe(1);
  });

  it('changes nothing and writes no file when it cannot', async () => {
    await expect(withdrawChurch(owner, { churchId: a.churchId, operator: '  ', directory, now: NOW })).rejects.toBeInstanceOf(ChurchWithdrawalError);
    await expect(withdrawChurch(owner, { churchId: 'no-es-un-id', operator: 'eliab', directory, now: NOW })).rejects.toThrow('No hay una iglesia con ese id.');
    await expect(withdrawChurch(owner, { churchId: randomUUID(), operator: 'eliab', directory, now: NOW })).rejects.toThrow('No hay una iglesia con ese id.');
    await expect(withdrawChurch(owner, { churchId: a.churchId, operator: 'eliab', directory: 'retiros-relativos', now: NOW })).rejects.toThrow('ruta absoluta');
    await expect(withdrawChurch(owner, { churchId: a.churchId, operator: 'eliab', directory: path.join(process.cwd(), 'retiros'), now: NOW })).rejects.toThrow('repositorio');

    const blocker = path.join(scratch, 'archivo');
    await writeFile(blocker, 'x');
    await expect(withdrawChurch(owner, { churchId: a.churchId, operator: 'eliab', directory: path.join(blocker, 'retiros'), now: NOW })).rejects.toThrow(ChurchWithdrawalError);

    expect(await inChurch(a.churchId, `SELECT status::text FROM churches`)).toEqual([{ status: 'ACTIVE' }]);
    expect(await systemLog('church.withdrawn')).toEqual([]);
    await expect(stat(directory)).rejects.toThrow();
  });

  it('does not withdraw a church that is pending or already withdrawn', async () => {
    await inChurch(b.churchId, `UPDATE churches SET status = 'PENDING'`);
    await withdrawChurch(owner, { churchId: a.churchId, operator: 'eliab', directory, now: NOW });

    await expect(withdrawChurch(owner, { churchId: a.churchId, operator: 'eliab', directory, now: NOW })).rejects.toThrow('ya está retirada');
    await expect(withdrawChurch(owner, { churchId: b.churchId, operator: 'eliab', directory, now: NOW })).rejects.toThrow('en revisión');

    expect(await systemLog('church.withdrawn')).toHaveLength(1);
  });
});

describe('reactivating a church', () => {
  const withdrawn = () => withdrawChurch(owner, { churchId: a.churchId, operator: 'eliab', directory, now: NOW });

  it('brings it back active before the purge date, and the treasurer writes again', async () => {
    await withdrawn();

    await reactivateChurch(owner, { churchId: a.churchId, operator: 'ops', now: new Date('2027-02-13T10:00:00-05:00') });

    const [row] = await inChurch(a.churchId, `SELECT status::text, withdrawn_at FROM churches`);
    expect(row).toEqual({ status: 'ACTIVE', withdrawn_at: null });
    await expect(createMoneyAccount(db, a.treasurerId, { name: 'Banco de prueba' })).resolves.toBeDefined();
  });

  it('leaves it in the log of the church and in the log of the system', async () => {
    await withdrawn();

    await reactivateChurch(owner, { churchId: a.churchId, operator: 'ops', now: new Date('2027-02-01T10:00:00-05:00') });

    const [entry] = await inChurch(a.churchId, `SELECT user_id, action, before, after FROM audit_logs WHERE action = 'church.reactivated'`);
    expect(entry).toEqual({
      user_id: 'system',
      action: 'church.reactivated',
      before: { status: 'WITHDRAWN' },
      after: { status: 'ACTIVE', operator: 'ops' },
    });
    expect(await systemLog('church.reactivated')).toEqual([
      { action: 'church.reactivated', entity: 'Church', entity_id: a.churchId, operator: 'ops', before: { status: 'WITHDRAWN' }, after: { status: 'ACTIVE', churchId: a.churchId } },
    ]);
  });

  it('refuses when 30 days have passed, and keeps the church withdrawn', async () => {
    await withdrawn();

    await expect(reactivateChurch(owner, { churchId: a.churchId, operator: 'ops', now: new Date('2027-02-14T00:00:00-05:00') })).rejects.toThrow('Ya pasaron 30 días');

    expect(await inChurch(a.churchId, `SELECT status::text FROM churches`)).toEqual([{ status: 'WITHDRAWN' }]);
    expect(await systemLog('church.reactivated')).toEqual([]);
  });

  it('refuses a church that is not withdrawn, asks who, and does not know a made-up church', async () => {
    await expect(reactivateChurch(owner, { churchId: b.churchId, operator: 'ops', now: NOW })).rejects.toThrow('no está retirada');
    await withdrawn();
    await expect(reactivateChurch(owner, { churchId: a.churchId, operator: ' ', now: NOW })).rejects.toBeInstanceOf(ChurchWithdrawalError);
    await expect(reactivateChurch(owner, { churchId: randomUUID(), operator: 'ops', now: NOW })).rejects.toThrow('No hay una iglesia con ese id.');
    await expect(reactivateChurch(owner, { churchId: 'no-es-un-id', operator: 'ops', now: NOW })).rejects.toBeInstanceOf(ChurchWithdrawalError);
  });

  it('only changes that church', async () => {
    await withdrawn();
    await withdrawChurch(owner, { churchId: b.churchId, operator: 'eliab', directory, now: NOW });

    await reactivateChurch(owner, { churchId: a.churchId, operator: 'ops', now: NOW });

    expect(await inChurch(b.churchId, `SELECT status::text FROM churches`)).toEqual([{ status: 'WITHDRAWN' }]);
  });
});
