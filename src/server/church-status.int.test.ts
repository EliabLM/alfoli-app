import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { ChurchStatus } from '@/domain/church-details';
import { auditLog, church, type Church } from '@/test/church';
import { appPool, insertChurch, ownerPool, resetDatabase } from '@/test/db';
import { treasuryWrites } from '@/test/treasury-writes';
import { acceptPrivacyNotice } from './privacy';
import { findChurchOfUser } from './churches';
import { createDb } from './db';
import { changeName, changePassword } from './profile';
import * as treasury from './treasury';
import { NotAllowedError } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

let a: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await church(db, 'Iglesia A');
});

async function setStatus(churchId: string, status: ChurchStatus): Promise<void> {
  const client = await ownerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    await client.query(`UPDATE churches SET status = $2::"ChurchStatus" WHERE id = $1`, [churchId, status]);
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

const IN_REVIEW = 'Su iglesia está en revisión: todavía no puede registrar nada.';
const WITHDRAWN = 'Esta iglesia ya no usa Alfolí.';

describe('a church created the old way', () => {
  it('is active and has no details', async () => {
    const { churchId } = await insertChurch('Antigua');

    const client = await ownerPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
      const { rows } = await client.query(
        `SELECT status::text, nit, city, address, phone, email, representative, contact, withdrawn_at FROM churches`,
      );
      await client.query('COMMIT');
      expect(rows).toEqual([
        { status: 'ACTIVE', nit: null, city: null, address: null, phone: null, email: null, representative: null, contact: null, withdrawn_at: null },
      ]);
    } finally {
      client.release();
    }
  });

  it('is found with its status', async () => {
    expect(await findChurchOfUser(db, a.treasurerId)).toMatchObject({ id: a.churchId, status: 'ACTIVE' });
  });
});

describe.each([
  ['PENDING', IN_REVIEW],
  ['WITHDRAWN', WITHDRAWN],
] as const)('a %s church', (status, message) => {
  beforeEach(() => setStatus(a.churchId, status));

  it('is found with its status', async () => {
    expect(await findChurchOfUser(db, a.treasurerId)).toMatchObject({ status });
  });

  it.each(Object.keys(treasuryWrites(db)))('refuses %s to the treasurer and leaves no trace', async (name) => {
    const entriesBefore = (await ownerPool.query('SELECT count(*)::int AS n FROM entries')).rows[0].n;

    await expect(treasuryWrites(db)[name](a.treasurerId)).rejects.toThrow(new NotAllowedError(message));

    expect((await ownerPool.query('SELECT count(*)::int AS n FROM entries')).rows[0].n).toBe(entriesBefore);
    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('refuses a pastor with the same message', async () => {
    await expect(treasury.createMember(db, a.pastorId, { name: 'Otro', type: 'PERSON' })).rejects.toThrow(
      new NotAllowedError(message),
    );
  });

  it('refuses the user to change their name or password', async () => {
    await expect(changeName(db, a.treasurerId, 'Otro Nombre')).rejects.toThrow(new NotAllowedError(message));
    await expect(
      changePassword(db, { userId: a.treasurerId, headers: new Headers() }, { current: 'clave-segura-123', next: 'otra-clave-456', repeated: 'otra-clave-456' }),
    ).rejects.toThrow(new NotAllowedError(message));
  });

  it('refuses the privacy notice acceptance', async () => {
    await expect(acceptPrivacyNotice(db, { churchId: a.churchId, userId: a.treasurerId })).rejects.toThrow(
      new NotAllowedError(message),
    );
    expect((await ownerPool.query('SELECT count(*)::int AS n FROM privacy_acceptances')).rows[0].n).toBe(0);
  });

  it('still lets the treasurer and the pastor read', async () => {
    await expect(treasury.listFunds(db, a.treasurerId)).resolves.not.toHaveLength(0);
    await expect(treasury.getHome(db, a.pastorId)).resolves.toBeDefined();
    await expect(treasury.listAuditLog(db, a.treasurerId)).resolves.toBeDefined();
  });

  it('writes again once it is active', async () => {
    await setStatus(a.churchId, 'ACTIVE');

    await expect(treasury.createMember(db, a.treasurerId, { name: 'Otro Miembro', type: 'PERSON' })).resolves.toMatchObject({
      name: 'Otro Miembro',
    });
  });
});

describe('an invitation of a church that is no longer active', () => {
  it.each([
    ['PENDING', IN_REVIEW],
    ['WITHDRAWN', WITHDRAWN],
  ] as const)('cannot be accepted when the church is %s', async (status, message) => {
    const { token } = await treasury.invitePastor(db, a.treasurerId, { email: 'elena@ejemplo.test' });
    await setStatus(a.churchId, status);

    await expect(
      treasury.acceptInvitation(db, token, { name: 'Elena Prueba', password: 'clave-segura-123' }),
    ).rejects.toThrow(new NotAllowedError(message));
    expect((await ownerPool.query(`SELECT count(*)::int AS n FROM users WHERE email = 'elena@ejemplo.test'`)).rows[0].n).toBe(0);
  });
});
