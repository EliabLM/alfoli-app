import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PRIVACY_NOTICE_VERSION } from '@/domain/privacy';
import { appPool, asApp, insertChurch, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import { acceptPrivacyNotice, acceptedPrivacyVersion, PrivacyNoticeError } from './privacy';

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
