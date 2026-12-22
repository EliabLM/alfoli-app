import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { LEGAL_TEXT_TYPES, LEGAL_TEXT_VERSIONS } from '@/domain/legal-texts';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import { FlagOffError, flags } from './flags';
import { acceptedLegalTexts, acceptLegalTexts, readLegalTexts, recordLegalAcceptance } from './legal-texts';
import { acceptPrivacyNotice } from './privacy';
import { NotAllowedError, TreasuryError } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  await turnOn(a);
  await turnOn(b);
});

const turnOn = (church: Church) => flags.set(owner, { key: 'legal-texts', enabled: true, churchId: church.churchId, operator: 'ops' });

const asOwnerOf = async (churchId: string, sql: string, params: unknown[] = []) => {
  const client = await ownerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    await client.query(sql, params);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const everything = [...LEGAL_TEXT_TYPES];

const rows = (church: Church) =>
  asApp({ churchId: church.churchId }, async (client) =>
    (
      await client.query(
        `SELECT user_id, text_type::text, text_version, notice_version, represents_church, accepted_at FROM privacy_acceptances ORDER BY text_type`,
      )
    ).rows,
  );

const legalLog = async (church: Church) => (await auditLog(church.churchId)).filter((entry) => entry.action === 'legal.accepted');

describe('acceptLegalTexts', () => {
  it('records each text with type, version, date, user and the representation declaration', async () => {
    const before = Date.now();
    await acceptLegalTexts(db, { churchId: a.churchId, userId: a.treasurerId, marked: everything });

    const saved = await rows(a);
    expect(saved.map((row) => row.text_type).sort()).toEqual([...everything].sort());
    for (const row of saved) {
      expect(row.user_id).toBe(a.treasurerId);
      expect(row.text_version).toBe(LEGAL_TEXT_VERSIONS[row.text_type as keyof typeof LEGAL_TEXT_VERSIONS]);
      expect(row.accepted_at.getTime()).toBeGreaterThanOrEqual(before - 1000);
    }
    expect(saved.filter((row) => row.represents_church).map((row) => row.text_type)).toEqual(['TERMS']);
    expect(await acceptedLegalTexts(db, a.churchId, a.treasurerId)).toHaveLength(3);
  });

  it('notes each acceptance in the audit log with ids and versions only', async () => {
    await acceptLegalTexts(db, { churchId: a.churchId, userId: a.treasurerId, marked: everything });

    const logged = await legalLog(a);
    expect(logged).toHaveLength(3);
    expect(logged.every((entry) => entry.userId === a.treasurerId && entry.entity === 'PrivacyAcceptance')).toBe(true);
    const terms = logged.find((entry) => entry.after.textType === 'TERMS');
    expect(terms.after).toEqual({ textType: 'TERMS', textVersion: '1', representsChurch: true });
  });

  it('does not count what the treasurer accepted of the provisional notice', async () => {
    await acceptPrivacyNotice(db, { churchId: a.churchId, userId: a.treasurerId });

    const view = await readLegalTexts(db, a.treasurerId);
    expect(view.pending).toEqual(everything);
    expect((await rows(a))[0].notice_version).toBe('2026-12-provisional');
  });

  it('keeps what was accepted before when it records the new texts', async () => {
    await acceptPrivacyNotice(db, { churchId: a.churchId, userId: a.treasurerId });
    await acceptLegalTexts(db, { churchId: a.churchId, userId: a.treasurerId, marked: everything });

    expect(await rows(a)).toHaveLength(4);
    expect((await readLegalTexts(db, a.treasurerId)).pending).toEqual([]);
  });

  it('asks only for the text whose version changed', async () => {
    await acceptLegalTexts(db, { churchId: a.churchId, userId: a.treasurerId, marked: everything });
    await asOwnerOf(a.churchId, `UPDATE privacy_acceptances SET text_version = '0', notice_version = 'ALFOLI_NOTICE:0' WHERE text_type = 'ALFOLI_NOTICE'`);

    expect((await readLegalTexts(db, a.treasurerId)).pending).toEqual(['ALFOLI_NOTICE']);
    await acceptLegalTexts(db, { churchId: a.churchId, userId: a.treasurerId, marked: ['ALFOLI_NOTICE'] });
    const saved = await rows(a);
    expect(saved.filter((row) => row.text_type === 'ALFOLI_NOTICE' && row.text_version === LEGAL_TEXT_VERSIONS.ALFOLI_NOTICE)).toHaveLength(1);
    expect(saved.find((row) => row.text_type === 'ALFOLI_NOTICE' && row.text_version === '1').represents_church).toBe(false);
  });

  it('refuses and saves nothing when a pending text is not marked', async () => {
    await expect(acceptLegalTexts(db, { churchId: a.churchId, userId: a.treasurerId, marked: ['TERMS'] })).rejects.toThrow(
      /Falta marcar: Aviso de privacidad de Alfolí; Aviso de privacidad de la iglesia\./,
    );
    expect(await rows(a)).toHaveLength(0);
    expect(await legalLog(a)).toHaveLength(0);
  });

  it('keeps a single record per text when the treasurer accepts twice', async () => {
    await acceptLegalTexts(db, { churchId: a.churchId, userId: a.treasurerId, marked: everything });
    await acceptLegalTexts(db, { churchId: a.churchId, userId: a.treasurerId, marked: everything });

    expect(await rows(a)).toHaveLength(3);
    expect(await legalLog(a)).toHaveLength(3);
  });

  it('refuses a pastor: only the treasurer accepts', async () => {
    await expect(acceptLegalTexts(db, { churchId: a.churchId, userId: a.pastorId, marked: everything })).rejects.toThrow(TreasuryError);
    expect(await rows(a)).toHaveLength(0);
  });

  it('refuses the treasurer of another church', async () => {
    await expect(acceptLegalTexts(db, { churchId: a.churchId, userId: b.treasurerId, marked: everything })).rejects.toThrow(TreasuryError);
  });

  it('refuses when the flag is off for the church', async () => {
    await flags.set(owner, { key: 'legal-texts', enabled: false, churchId: a.churchId, operator: 'ops' });

    await expect(acceptLegalTexts(db, { churchId: a.churchId, userId: a.treasurerId, marked: everything })).rejects.toThrow(FlagOffError);
    expect(await rows(a)).toHaveLength(0);
  });

  it('refuses a church that is in review or withdrawn', async () => {
    await asOwnerOf(a.churchId, `UPDATE churches SET status = 'PENDING' WHERE id = $1`, [a.churchId]);

    await expect(acceptLegalTexts(db, { churchId: a.churchId, userId: a.treasurerId, marked: everything })).rejects.toThrow(NotAllowedError);
    expect(await rows(a)).toHaveLength(0);
  });

  it('does not show the acceptances of one church to another', async () => {
    await acceptLegalTexts(db, { churchId: a.churchId, userId: a.treasurerId, marked: everything });

    expect(await rows(b)).toHaveLength(0);
    expect((await readLegalTexts(db, b.treasurerId)).pending).toEqual(everything);
    expect(await acceptedLegalTexts(db, b.churchId, a.treasurerId)).toHaveLength(0);
  });
});

describe('recordLegalAcceptance', () => {
  it('saves the acceptance inside the transaction of the caller, even for a church in review', async () => {
    await asOwnerOf(a.churchId, `UPDATE churches SET status = 'PENDING' WHERE id = $1`, [a.churchId]);

    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.church_id', ${a.churchId}, true)`;
      await recordLegalAcceptance(tx, { churchId: a.churchId, userId: a.treasurerId, types: everything, representsChurch: true });
    });

    expect(await rows(a)).toHaveLength(3);
    expect(await legalLog(a)).toHaveLength(3);
  });

  it('leaves nothing behind when the transaction of the caller fails', async () => {
    await expect(
      db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.church_id', ${a.churchId}, true)`;
        await recordLegalAcceptance(tx, { churchId: a.churchId, userId: a.treasurerId, types: everything, representsChurch: true });
        throw new Error('registro fallido');
      }),
    ).rejects.toThrow('registro fallido');

    expect(await rows(a)).toHaveLength(0);
    expect(await legalLog(a)).toHaveLength(0);
  });
});

describe('readLegalTexts', () => {
  it('gives the pastor the texts and the data of the church, with nothing pending', async () => {
    const view = await readLegalTexts(db, a.pastorId);

    expect(view.role).toBe('PASTOR');
    expect(view.pending).toEqual([]);
    expect(view.church.name).toBe('Iglesia A');
  });

  it('gives the treasurer what is pending and what the church has filled in', async () => {
    await asOwnerOf(a.churchId, `UPDATE churches SET city = 'Ciudad de Prueba', representative = 'Pastor Ejemplo' WHERE id = $1`, [a.churchId]);

    const view = await readLegalTexts(db, a.treasurerId);

    expect(view.pending).toEqual(everything);
    expect(view.church).toMatchObject({ city: 'Ciudad de Prueba', representative: 'Pastor Ejemplo', nit: null });
  });

  it('is refused while the flag is off', async () => {
    await flags.set(owner, { key: 'legal-texts', enabled: false, churchId: a.churchId, operator: 'ops' });

    await expect(readLegalTexts(db, a.pastorId)).rejects.toThrow(FlagOffError);
  });

  it('refuses a user without a church', async () => {
    await expect(readLegalTexts(db, randomUUID())).rejects.toThrow(NotAllowedError);
  });
});

describe('the public addresses in the texts of a church', () => {
  const publicIdOf = async (church: Church) => {
    const client = await ownerPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.church_id', $1, true)`, [church.churchId]);
      const { rows: found } = await client.query<{ public_id: string }>(`SELECT public_id FROM churches WHERE id = $1`, [church.churchId]);
      await client.query('COMMIT');
      return found[0].public_id;
    } finally {
      client.release();
    }
  };

  it('brings the short identifier of its own church, never of another', async () => {
    const [idA, idB] = await Promise.all([publicIdOf(a), publicIdOf(b)]);
    expect((await readLegalTexts(db, a.treasurerId)).publicId).toBe(idA);
    expect((await readLegalTexts(db, b.pastorId)).publicId).toBe(idB);
  });

  it('says whether the public pages are on, so the texts only point to a page that exists', async () => {
    expect((await readLegalTexts(db, a.treasurerId)).publicPages).toBe(false);
    await flags.set(owner, { key: 'public-legal-pages', enabled: true, operator: 'ops' });
    expect((await readLegalTexts(db, a.treasurerId)).publicPages).toBe(true);
    expect((await readLegalTexts(db, a.pastorId)).publicPages).toBe(true);
  });
});
