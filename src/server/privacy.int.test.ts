import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PRIVACY_NOTICE_VERSION } from '@/domain/privacy';
import { auditLog } from '@/test/church';
import { appPool, asApp, insertChurch, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import { acceptPrivacyNotice, acceptedPrivacyVersion, PrivacyNoticeError } from './privacy';
import { listAuditLog } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

beforeEach(resetDatabase);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

describe('acceptPrivacyNotice', () => {
  it('records the acceptance with date and version', async () => {
    const { churchId, userId } = await insertChurch('Uno');
    expect(await acceptedPrivacyVersion(db, churchId, userId)).toBeNull();

    const before = Date.now();
    await acceptPrivacyNotice(db, { churchId, userId });

    expect(await acceptedPrivacyVersion(db, churchId, userId)).toBe(PRIVACY_NOTICE_VERSION);
    const rows = await asApp({ churchId }, async (client) =>
      (await client.query('SELECT user_id, notice_version, accepted_at FROM privacy_acceptances')).rows,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(userId);
    expect(rows[0].accepted_at.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it('keeps a single record when the treasurer accepts twice', async () => {
    const { churchId, userId } = await insertChurch('Uno');

    await acceptPrivacyNotice(db, { churchId, userId });
    await acceptPrivacyNotice(db, { churchId, userId });

    const rows = await asApp({ churchId }, async (client) => (await client.query('SELECT id FROM privacy_acceptances')).rows);
    expect(rows).toHaveLength(1);
  });

  it('refuses a pastor: only the treasurer accepts', async () => {
    const { churchId } = await insertChurch('Uno');
    const pastorId = randomUUID();
    await appPool.query(
      `INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ($1, 'Pastor Prueba', $2, false, now(), now())`,
      [pastorId, `${pastorId}@ejemplo.test`],
    );
    await asApp({ churchId }, (client) =>
      client.query(`INSERT INTO memberships (id, church_id, user_id, role) VALUES ($1, $2, $3, 'PASTOR')`, [
        randomUUID(),
        churchId,
        pastorId,
      ]),
    );

    await expect(acceptPrivacyNotice(db, { churchId, userId: pastorId })).rejects.toThrow(PrivacyNoticeError);
  });

  it('refuses a treasurer of another church', async () => {
    const one = await insertChurch('Uno');
    const two = await insertChurch('Dos');

    await expect(acceptPrivacyNotice(db, { churchId: one.churchId, userId: two.userId })).rejects.toThrow(
      PrivacyNoticeError,
    );
  });
});

/** The acceptances noted in the log of a church (insertChurch leaves an entry of its own). */
const noted = async (churchId: string) => (await auditLog(churchId)).filter((entry) => entry.action === 'privacy.accepted');

describe('the audit log', () => {
  it('notes the acceptance with date, user, church and notice version, and nothing personal', async () => {
    const { churchId, userId } = await insertChurch('Uno');

    const before = Date.now();
    await acceptPrivacyNotice(db, { churchId, userId });

    const [acceptance] = await asApp({ churchId }, async (client) =>
      (await client.query('SELECT id FROM privacy_acceptances')).rows,
    );
    expect(await noted(churchId)).toEqual([
      {
        userId,
        action: 'privacy.accepted',
        entity: 'PrivacyAcceptance',
        entityId: acceptance.id,
        before: null,
        after: { noticeVersion: PRIVACY_NOTICE_VERSION },
      },
    ]);
    const [row] = await asApp({ churchId }, async (client) =>
      (await client.query(`SELECT church_id, created_at FROM audit_logs WHERE action = 'privacy.accepted'`)).rows,
    );
    expect(row.church_id).toBe(churchId);
    expect(row.created_at.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it('keeps no acceptance when the entry cannot be written', async () => {
    const { churchId, userId } = await insertChurch('Uno');
    await ownerPool.query(`ALTER TABLE audit_logs ADD CONSTRAINT refuse_privacy CHECK (action <> 'privacy.accepted')`);

    try {
      await expect(acceptPrivacyNotice(db, { churchId, userId })).rejects.toThrow(/refuse_privacy/);
    } finally {
      await ownerPool.query('ALTER TABLE audit_logs DROP CONSTRAINT refuse_privacy');
    }

    expect(await acceptedPrivacyVersion(db, churchId, userId)).toBeNull();
    expect(await noted(churchId)).toEqual([]);
  });

  it('notes it once when the same version is accepted twice, even at the same time', async () => {
    const one = await insertChurch('Uno');
    const two = await insertChurch('Dos');

    await acceptPrivacyNotice(db, one);
    await acceptPrivacyNotice(db, one);
    await Promise.all([acceptPrivacyNotice(db, two), acceptPrivacyNotice(db, two)]);

    expect(await noted(one.churchId)).toHaveLength(1);
    expect(await noted(two.churchId)).toHaveLength(1);
  });

  it('reads in Spanish in the log of that church only', async () => {
    const one = await insertChurch('Uno');
    const two = await insertChurch('Dos');
    await acceptPrivacyNotice(db, one);

    const [row] = (await listAuditLog(db, one.userId)).rows;

    expect(row).toMatchObject({
      who: { name: 'Tesorero Uno', role: 'TREASURER' },
      label: { sentence: 'aceptó el aviso de privacidad', title: 'Aviso de privacidad aceptado' },
      what: `Versión ${PRIVACY_NOTICE_VERSION}`,
      changes: [{ field: 'Versión del aviso', before: null, after: PRIVACY_NOTICE_VERSION }],
    });
    expect((await listAuditLog(db, two.userId)).rows.map((entry) => entry.action)).toEqual(['test.Dos']);
  });
});

describe('isolation between churches', () => {
  it('one church does not see the acceptances of another', async () => {
    const one = await insertChurch('Uno');
    const two = await insertChurch('Dos');
    await acceptPrivacyNotice(db, one);

    const seenByTwo = await asApp({ churchId: two.churchId }, async (client) =>
      (await client.query('SELECT id FROM privacy_acceptances')).rows,
    );
    expect(seenByTwo).toEqual([]);
    expect(await acceptedPrivacyVersion(db, two.churchId, one.userId)).toBeNull();
  });

  it('the app role cannot write an acceptance for another church', async () => {
    const one = await insertChurch('Uno');
    const two = await insertChurch('Dos');

    await expect(
      asApp({ churchId: two.churchId }, (client) =>
        client.query(
          `INSERT INTO privacy_acceptances (id, church_id, user_id, notice_version) VALUES ($1, $2, $3, 'x')`,
          [randomUUID(), one.churchId, one.userId],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe('append-only', () => {
  it('the app role can neither update nor delete an acceptance', async () => {
    const { churchId, userId } = await insertChurch('Uno');
    await acceptPrivacyNotice(db, { churchId, userId });

    await expect(
      asApp({ churchId }, (client) => client.query(`UPDATE privacy_acceptances SET notice_version = 'x'`)),
    ).rejects.toThrow(/permission denied/);
    await expect(asApp({ churchId }, (client) => client.query(`DELETE FROM privacy_acceptances`))).rejects.toThrow(
      /permission denied/,
    );
  });
});
