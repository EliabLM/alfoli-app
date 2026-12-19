import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { isPublicChurchId } from '@/domain/public-pages';
import { church as makeChurch, type Church } from '@/test/church';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import { createFlags, FlagOffError } from './flags';
import { findPublicChurch, readChurchPolicy } from './public-pages';
import type { FlagRegistry } from '@/domain/flags';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

let a: Church;
let b: Church;

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

async function asOwnerOf(churchId: string, sql: string, values: unknown[] = []): Promise<void> {
  const client = await ownerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    await client.query(sql, values);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

const publicIdOf = async (churchId: string): Promise<string> => {
  const client = await ownerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    const { rows } = await client.query<{ public_id: string }>(`SELECT public_id FROM churches WHERE id = $1`, [churchId]);
    await client.query('COMMIT');
    return rows[0].public_id;
  } finally {
    client.release();
  }
};

async function rowsSeenWith(setting: string, publicId: string | null): Promise<{ id: string }[]> {
  const client = await appPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', '', true)`);
    if (publicId !== null) await client.query(`SELECT set_config($1, $2, true)`, [setting, publicId]);
    const { rows } = await client.query<{ id: string }>(`SELECT id FROM churches`);
    await client.query('COMMIT');
    return rows;
  } finally {
    client.release();
  }
}

const setStatus = (churchId: string, status: string) =>
  asOwnerOf(churchId, `UPDATE churches SET status = $2::"ChurchStatus" WHERE id = $1`, [churchId, status]);

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  await asOwnerOf(
    a.churchId,
    `UPDATE churches SET nit = '900.000.001-1', city = 'Ciudad A', address = 'Calle A', phone = '300 000 0001', email = 'a@ejemplo.test',
       representative = 'Pastor A', contact = 'consultas-a@ejemplo.test' WHERE id = $1`,
    [a.churchId],
  );
  await asOwnerOf(b.churchId, `UPDATE churches SET city = 'Ciudad B', representative = 'Pastor B' WHERE id = $1`, [b.churchId]);
});

describe('the short identifier of a church', () => {
  it('is random, well formed and different for every church', async () => {
    const twins = await Promise.all([...'abcdefghijkl'].map((letter) => makeChurch(db, `Iglesia Gemela ${letter}`)));
    const ids = await Promise.all([a, b, ...twins].map((church) => publicIdOf(church.churchId)));
    expect(ids.every(isPublicChurchId)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('is not made from the id or the name of the church', async () => {
    const id = await publicIdOf(a.churchId);
    expect(a.churchId.replace(/-/g, '')).not.toContain(id);
    expect(id).not.toBe('iglesiaa');
  });

  it('is given to a church inserted the way the previous version of the app inserts it', async () => {
    const churchId = randomUUID();
    await asOwnerOf(churchId, `INSERT INTO churches (id, name) VALUES ($1, 'Iglesia Anterior')`, [churchId]);
    expect(isPublicChurchId(await publicIdOf(churchId))).toBe(true);
  });
});

describe('finding a church by its short identifier', () => {
  it('gives the data of the policy of that church and nothing else', async () => {
    expect(await findPublicChurch(db, await publicIdOf(a.churchId))).toEqual({
      name: 'Iglesia A',
      nit: '900.000.001-1',
      city: 'Ciudad A',
      address: 'Calle A',
      phone: '300 000 0001',
      email: 'a@ejemplo.test',
      representative: 'Pastor A',
      contact: 'consultas-a@ejemplo.test',
    });
  });

  it('never gives the data of another church', async () => {
    expect((await findPublicChurch(db, await publicIdOf(b.churchId)))?.name).toBe('Iglesia B');
    expect((await findPublicChurch(db, await publicIdOf(a.churchId)))?.name).toBe('Iglesia A');
  });

  it('gives the same nothing for an unknown identifier and for a church that is not active', async () => {
    const unknown = await findPublicChurch(db, 'zzzzzzzzzz');
    await setStatus(a.churchId, 'PENDING');
    const pending = await findPublicChurch(db, await publicIdOf(a.churchId));
    await setStatus(a.churchId, 'WITHDRAWN');
    const withdrawn = await findPublicChurch(db, await publicIdOf(a.churchId));
    expect(unknown).toBeNull();
    expect(pending).toBeNull();
    expect(withdrawn).toBeNull();
  });

  it('serves again a church that was reactivated', async () => {
    const id = await publicIdOf(a.churchId);
    await setStatus(a.churchId, 'PENDING');
    expect(await findPublicChurch(db, id)).toBeNull();
    await setStatus(a.churchId, 'ACTIVE');
    expect((await findPublicChurch(db, id))?.name).toBe('Iglesia A');
  });

  it('does not even ask the database for something that cannot be an identifier', async () => {
    for (const value of ['', 'A', "' OR 1=1 --", '%', 'k7m2x9qa3b/..', 'k7m2x9qa3'.padEnd(500, 'x')]) {
      expect(await findPublicChurch(db, value)).toBeNull();
    }
  });
});

describe('what the app role can read about churches with no session', () => {
  it('nothing, when it names no church and no identifier', async () => {
    expect(await rowsSeenWith('app.public_id', null)).toEqual([]);
  });

  it('only the active church whose identifier it names, never the list', async () => {
    const id = await publicIdOf(a.churchId);
    expect(await rowsSeenWith('app.public_id', id)).toEqual([{ id: a.churchId }]);
    expect(await rowsSeenWith('app.public_id', '')).toEqual([]);
    expect(await rowsSeenWith('app.public_id', '%')).toEqual([]);
    expect(await rowsSeenWith('app.public_id', id.slice(0, 5))).toEqual([]);
    await setStatus(a.churchId, 'PENDING');
    expect(await rowsSeenWith('app.public_id', id)).toEqual([]);
  });

  it('keeps the policy of every church apart from the others', async () => {
    const [idA, idB] = await Promise.all([publicIdOf(a.churchId), publicIdOf(b.churchId)]);
    expect(await rowsSeenWith('app.public_id', idA)).toEqual([{ id: a.churchId }]);
    expect(await rowsSeenWith('app.public_id', idB)).toEqual([{ id: b.churchId }]);
  });
});

describe('reading the policy of a church behind its flag', () => {
  const registry = { 'public-legal-pages': { description: 'Páginas públicas de prueba', scope: 'public' } } as const satisfies FlagRegistry;
  const testFlags = createFlags(registry);

  it('is rejected while the public pages are off', async () => {
    await expect(readChurchPolicy(db, await publicIdOf(a.churchId))).rejects.toBeInstanceOf(FlagOffError);
  });

  it('answers once the public pages are on', async () => {
    await testFlags.set(owner, { key: 'public-legal-pages', enabled: true, operator: 'ops' });
    expect((await readChurchPolicy(db, await publicIdOf(a.churchId)))?.name).toBe('Iglesia A');
    expect(await readChurchPolicy(db, 'zzzzzzzzzz')).toBeNull();
  });
});
