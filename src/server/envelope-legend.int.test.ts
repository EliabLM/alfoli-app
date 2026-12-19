import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { legendText, renderEnvelopeLegend } from '@/domain/envelope-legend';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import { downloadEnvelopeLegend, readEnvelopeLegend } from './envelope-legend';
import { flags, FlagOffError } from './flags';
import { listAuditLog, NotAllowedError } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

const BASE = 'https://alfoli.example';

let a: Church;
let b: Church;

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

async function asOwnerOf<T>(churchId: string, sql: string, values: unknown[] = []): Promise<T[]> {
  const client = await ownerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    const { rows } = await client.query(sql, values);
    await client.query('COMMIT');
    return rows as T[];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

const publicIdOf = async (churchId: string) =>
  (await asOwnerOf<{ public_id: string }>(churchId, `SELECT public_id FROM churches WHERE id = $1`, [churchId]))[0].public_id;

const downloadedAt = async (churchId: string) =>
  (await asOwnerOf<{ at: Date | null }>(churchId, `SELECT legend_downloaded_at AS at FROM churches WHERE id = $1`, [churchId]))[0].at;

const legendLog = async (churchId: string) => (await auditLog(churchId)).filter((entry) => entry.action === 'church.legendDownloaded');

const turnOn = (key: 'envelope-legend' | 'public-legal-pages', churchId?: string) =>
  flags.set(owner, { key, enabled: true, operator: 'ops', ...(churchId && key === 'envelope-legend' ? { churchId } : {}) });

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  await asOwnerOf(
    a.churchId,
    `UPDATE churches SET nit = '900.000.001-1', city = 'Ciudad A', phone = '300 000 0001', contact = 'consultas-a@ejemplo.test' WHERE id = $1`,
    [a.churchId],
  );
  await asOwnerOf(b.churchId, `UPDATE churches SET city = 'Ciudad B', phone = '300 000 0002', contact = 'consultas-b@ejemplo.test' WHERE id = $1`, [b.churchId]);
});

describe('reading the legend of the envelope', () => {
  it('is rejected while the flag is off, and for the church that does not have it', async () => {
    await expect(readEnvelopeLegend(db, a.treasurerId, BASE)).rejects.toBeInstanceOf(FlagOffError);
    await turnOn('envelope-legend', a.churchId);
    await expect(readEnvelopeLegend(db, a.treasurerId, BASE)).resolves.toMatchObject({ church: { name: 'Iglesia A' } });
    await expect(readEnvelopeLegend(db, b.treasurerId, BASE)).rejects.toBeInstanceOf(FlagOffError);
  });

  it('is for the treasurer only', async () => {
    await turnOn('envelope-legend');
    await expect(readEnvelopeLegend(db, a.pastorId, BASE)).rejects.toBeInstanceOf(NotAllowedError);
    await expect(readEnvelopeLegend(db, a.pastorId, BASE)).rejects.toThrow('Solo el tesorero');
  });

  it('brings the data of the church of the treasurer, never of another', async () => {
    await turnOn('envelope-legend');
    expect((await readEnvelopeLegend(db, a.treasurerId, BASE)).church).toMatchObject({
      name: 'Iglesia A',
      nit: '900.000.001-1',
      city: 'Ciudad A',
      contact: 'consultas-a@ejemplo.test',
    });
    expect((await readEnvelopeLegend(db, b.treasurerId, BASE)).church.name).toBe('Iglesia B');
  });

  it('has no public address while the public pages are off', async () => {
    await turnOn('envelope-legend');
    expect((await readEnvelopeLegend(db, a.treasurerId, BASE)).policyUrl).toBeNull();
  });

  it('has the public address of its own policy once the public pages are on', async () => {
    await turnOn('envelope-legend');
    await turnOn('public-legal-pages');
    const [idA, idB] = await Promise.all([publicIdOf(a.churchId), publicIdOf(b.churchId)]);
    expect((await readEnvelopeLegend(db, a.treasurerId, BASE)).policyUrl).toBe(`${BASE}/p/${idA}`);
    expect((await readEnvelopeLegend(db, b.treasurerId, `${BASE}/`)).policyUrl).toBe(`${BASE}/p/${idB}`);
  });
});

describe('downloading the legend of the envelope', () => {
  beforeEach(async () => {
    await turnOn('envelope-legend');
    await turnOn('public-legal-pages');
  });

  it('gives the text of the legend with the data and the policy address of the church, in a named file', async () => {
    const { fileName, text } = await downloadEnvelopeLegend(db, a.treasurerId, { kind: 'ENVELOPE', format: 'TEXT', baseUrl: BASE });
    const view = await readEnvelopeLegend(db, a.treasurerId, BASE);
    expect(fileName).toBe('leyenda-sobre-Iglesia-A.txt');
    expect(text).toBe(legendText(renderEnvelopeLegend('ENVELOPE', view)));
    expect(text).toContain('Iglesia A, NIT 900.000.001-1, Ciudad A, usará su nombre');
    expect(text).toContain(`alfoli.example/p/${await publicIdOf(a.churchId)}`);
    expect(text).not.toContain('Iglesia B');
  });

  it('gives the stamp when it is the stamp that was asked for', async () => {
    const { fileName, text } = await downloadEnvelopeLegend(db, a.treasurerId, { kind: 'STAMP', format: 'TEXT', baseUrl: BASE });
    expect(fileName).toBe('leyenda-sello-Iglesia-A.txt');
    expect(text.split('\n')).toHaveLength(5);
  });

  it('writes who downloaded it, which one and how, in the log of the church, in the same transaction', async () => {
    await downloadEnvelopeLegend(db, a.treasurerId, { kind: 'STAMP', format: 'PRINT', baseUrl: BASE });
    expect(await legendLog(a.churchId)).toEqual([
      {
        userId: a.treasurerId,
        action: 'church.legendDownloaded',
        entity: 'Church',
        entityId: a.churchId,
        before: null,
        after: { legend: 'STAMP', legendFormat: 'PRINT' },
      },
    ]);
    expect(await legendLog(b.churchId)).toEqual([]);
  });

  it('is read in Spanish in the log screen', async () => {
    await downloadEnvelopeLegend(db, a.treasurerId, { kind: 'ENVELOPE', format: 'TEXT', baseUrl: BASE });
    const screen = await listAuditLog(db, a.treasurerId, {});
    expect(screen.rows[0]).toMatchObject({
      action: 'church.legendDownloaded',
      label: { badge: 'Descargó la leyenda del sobre' },
      who: { name: 'Tesorero Iglesia A', role: 'TREASURER' },
    });
  });

  it('marks the church as having downloaded it, once, and keeps writing the log', async () => {
    expect(await downloadedAt(a.churchId)).toBeNull();
    await downloadEnvelopeLegend(db, a.treasurerId, { kind: 'ENVELOPE', format: 'TEXT', baseUrl: BASE });
    const first = await downloadedAt(a.churchId);
    expect(first).toBeInstanceOf(Date);
    await downloadEnvelopeLegend(db, a.treasurerId, { kind: 'STAMP', format: 'TEXT', baseUrl: BASE });
    expect(await downloadedAt(a.churchId)).toEqual(first);
    expect(await legendLog(a.churchId)).toHaveLength(2);
    expect(await downloadedAt(b.churchId)).toBeNull();
  });

  it('is refused to a pastor, and leaves no trace', async () => {
    await expect(downloadEnvelopeLegend(db, a.pastorId, { kind: 'ENVELOPE', format: 'TEXT', baseUrl: BASE })).rejects.toThrow('Solo el tesorero');
    expect(await legendLog(a.churchId)).toEqual([]);
    expect(await downloadedAt(a.churchId)).toBeNull();
  });

  it('is refused to a church that has not the flag, and leaves no trace', async () => {
    await flags.set(owner, { key: 'envelope-legend', enabled: false, operator: 'ops', churchId: b.churchId });
    await expect(downloadEnvelopeLegend(db, b.treasurerId, { kind: 'ENVELOPE', format: 'TEXT', baseUrl: BASE })).rejects.toBeInstanceOf(FlagOffError);
    expect(await legendLog(b.churchId)).toEqual([]);
    expect(await downloadedAt(b.churchId)).toBeNull();
  });

  it('is refused to a church that is not active', async () => {
    await asOwnerOf(a.churchId, `UPDATE churches SET status = 'PENDING' WHERE id = $1`, [a.churchId]);
    await expect(downloadEnvelopeLegend(db, a.treasurerId, { kind: 'ENVELOPE', format: 'TEXT', baseUrl: BASE })).rejects.toThrow(
      'Su iglesia está en revisión',
    );
    expect(await legendLog(a.churchId)).toEqual([]);
  });

  it('leaves the line of queries incomplete, without blocking, when the church has no contact', async () => {
    await asOwnerOf(a.churchId, `UPDATE churches SET contact = NULL WHERE id = $1`, [a.churchId]);
    const { text } = await downloadEnvelopeLegend(db, a.treasurerId, { kind: 'ENVELOPE', format: 'TEXT', baseUrl: BASE });
    expect(text).toContain('Consultas: [por completar: contacto para consultas], tel. 300 000 0001.');
    expect(await legendLog(a.churchId)).toHaveLength(1);
  });
});
