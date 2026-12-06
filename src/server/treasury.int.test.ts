import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { createChurch } from './churches';
import { createDb } from './db';
import { createFund, listFunds, NotAllowedError } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

type Church = { churchId: string; treasurerId: string; pastorId: string };

/** A church made by the onboarding script, plus a pastor. */
async function church(name: string): Promise<Church> {
  const slug = name.toLowerCase().replace(/\W+/g, '-');
  const { churchId, userId } = await createChurch(db, {
    churchName: name,
    treasurer: { name: `Tesorero ${name}`, email: `tesorero-${slug}@ejemplo.test`, password: 'clave-segura-123' },
  });
  const pastorId = randomUUID();
  await appPool.query(
    `INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ($1, $2, $3, false, now(), now())`,
    [pastorId, `Pastor ${name}`, `pastor-${slug}@ejemplo.test`],
  );
  await asApp({ churchId }, (client) =>
    client.query(`INSERT INTO memberships (id, church_id, user_id, role) VALUES ($1, $2, $3, 'PASTOR')`, [
      randomUUID(),
      churchId,
      pastorId,
    ]),
  );
  return { churchId, treasurerId: userId, pastorId };
}

/** Audit entries of a church other than its onboarding, oldest first. */
async function auditLog(churchId: string) {
  return asApp({ churchId }, async (client) =>
    (await client.query(
      `SELECT user_id AS "userId", action, entity, entity_id AS "entityId", before, after
       FROM audit_logs WHERE action <> 'church.created' ORDER BY created_at, id`,
    )).rows,
  );
}

let a: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await church('Iglesia A');
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

describe('createFund', () => {
  it('lets the treasurer create a fund and records it in the audit log', async () => {
    const fund = await createFund(db, a.treasurerId, { name: 'Protemplo', restricted: true });

    expect(fund).toEqual({ id: expect.any(String), name: 'Protemplo', kind: 'REGULAR', active: true, restricted: true });
    expect(await listFunds(db, a.treasurerId)).toEqual([
      expect.objectContaining({ name: 'Diezmo de diezmos', kind: 'TITHE_OF_TITHES' }),
      fund,
    ]);
    expect(await auditLog(a.churchId)).toEqual([
      {
        userId: a.treasurerId,
        action: 'fund.created',
        entity: 'Fund',
        entityId: fund.id,
        before: null,
        after: { name: 'Protemplo', kind: 'REGULAR', active: true, restricted: true },
      },
    ]);
  });

  it('rejects an invalid fund without saving it or logging it', async () => {
    const attempt = createFund(db, a.treasurerId, { name: 'diezmo de diezmos' });

    await expect(attempt).rejects.toMatchObject({ errors: ['Ya existe un fondo con el nombre «Diezmo de diezmos».'] });
    expect(await listFunds(db, a.treasurerId)).toHaveLength(1);
    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('does not let a pastor write, though the pastor sees the funds', async () => {
    const attempt = createFund(db, a.pastorId, { name: 'Protemplo' });

    await expect(attempt).rejects.toThrow(NotAllowedError);
    await expect(attempt).rejects.toMatchObject({ errors: ['Solo el tesorero puede hacer cambios.'] });
    expect(await listFunds(db, a.pastorId)).toEqual([expect.objectContaining({ name: 'Diezmo de diezmos' })]);
    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('does not let a user without a church write or read', async () => {
    await expect(createFund(db, 'usuario-sin-iglesia', { name: 'Protemplo' })).rejects.toThrow(NotAllowedError);
    await expect(listFunds(db, 'usuario-sin-iglesia')).rejects.toThrow(NotAllowedError);
  });
});
