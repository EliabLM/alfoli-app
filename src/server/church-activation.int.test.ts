import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { church as makeChurch } from '@/test/church';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { activateChurch, ChurchActivationError, listPendingChurches } from './church-activation';
import { createChurch, findChurchOfUser } from './churches';
import { createDb } from './db';
import { flags } from './flags';
import { createMoneyAccount, NotAllowedError } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

const accepted = { types: ['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE'] as const, representsChurch: true };

async function pendingChurch(name: string, city = 'Ciudad de Prueba') {
  const slug = name.toLowerCase().replace(/\W+/g, '-');
  return createChurch(
    db,
    {
      churchName: name,
      details: { nit: '', city, address: 'Calle 1 # 2-3', phone: '300 000 0000', email: `${slug}@ejemplo.test`, representative: 'Pastor Ejemplo', contact: '' },
      treasurer: { name: 'Ana Prueba', email: `tesorero-${slug}@ejemplo.test`, password: 'clave-segura-123' },
    },
    { signup: { types: [...accepted.types], representsChurch: true } },
  );
}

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

const systemLog = async () =>
  (await ownerPool.query(`SELECT action, entity, entity_id, operator, before, after FROM system_audit_logs WHERE action = 'church.activated' ORDER BY seq`)).rows;

beforeEach(async () => {
  await resetDatabase();
  await flags.set(owner, { key: 'legal-texts', enabled: true, operator: 'test' });
});

describe('listing the churches that wait', () => {
  it('shows the pending ones with their registration date, and not the active ones', async () => {
    await makeChurch(db, 'Iglesia Activa');
    const first = await pendingChurch('Iglesia Uno', 'Ciudad Uno');
    const second = await pendingChurch('Iglesia Dos', 'Ciudad Dos');

    const pending = await listPendingChurches(owner);

    expect(pending.map(({ id, name, city, representative }) => ({ id, name, city, representative }))).toEqual([
      { id: first.churchId, name: 'Iglesia Uno', city: 'Ciudad Uno', representative: 'Pastor Ejemplo' },
      { id: second.churchId, name: 'Iglesia Dos', city: 'Ciudad Dos', representative: 'Pastor Ejemplo' },
    ]);
    expect(pending[0].registeredAt).toBeInstanceOf(Date);
    expect(pending[0].registeredAt.getTime()).toBeLessThanOrEqual(pending[1].registeredAt.getTime());
  });

  it('is empty when none waits', async () => {
    await makeChurch(db, 'Iglesia Activa');

    expect(await listPendingChurches(owner)).toEqual([]);
  });
});

describe('activating a church', () => {
  it('turns it active, with its activation date, and the treasurer can use the app', async () => {
    const { churchId, userId } = await pendingChurch('Iglesia Uno');
    await expect(createMoneyAccount(db, userId, { name: 'Banco de prueba' })).rejects.toBeInstanceOf(NotAllowedError);

    await expect(activateChurch(owner, { churchId, operator: 'eliab' })).resolves.toEqual({ changed: true });

    const [row] = await inChurch(churchId, `SELECT status::text, activated_at FROM churches`);
    expect(row.status).toBe('ACTIVE');
    expect(row.activated_at).toBeInstanceOf(Date);
    expect(await findChurchOfUser(db, userId)).toMatchObject({ status: 'ACTIVE' });
    await expect(createMoneyAccount(db, userId, { name: 'Banco de prueba' })).resolves.toBeDefined();
    expect(await listPendingChurches(owner)).toEqual([]);
  });

  it('leaves it in the log of the church, by the system user, and in the log of the system', async () => {
    const { churchId } = await pendingChurch('Iglesia Uno');

    await activateChurch(owner, { churchId, operator: 'eliab' });

    const [entry] = await inChurch(churchId, `SELECT user_id, action, entity, entity_id, before, after FROM audit_logs WHERE action = 'church.activated'`);
    expect(entry).toEqual({
      user_id: 'system',
      action: 'church.activated',
      entity: 'Church',
      entity_id: churchId,
      before: { status: 'PENDING' },
      after: { status: 'ACTIVE', operator: 'eliab' },
    });
    expect(await systemLog()).toEqual([
      { action: 'church.activated', entity: 'Church', entity_id: churchId, operator: 'eliab', before: { status: 'PENDING' }, after: { status: 'ACTIVE', churchId } },
    ]);
  });

  it('changes only that church', async () => {
    const one = await pendingChurch('Iglesia Uno');
    const two = await pendingChurch('Iglesia Dos');

    await activateChurch(owner, { churchId: one.churchId, operator: 'eliab' });

    expect((await listPendingChurches(owner)).map((church) => church.id)).toEqual([two.churchId]);
  });

  it('does nothing and writes nothing the second time', async () => {
    const { churchId } = await pendingChurch('Iglesia Uno');
    await activateChurch(owner, { churchId, operator: 'eliab' });

    await expect(activateChurch(owner, { churchId, operator: 'ops' })).resolves.toEqual({ changed: false });

    expect(await systemLog()).toHaveLength(1);
    expect(await inChurch(churchId, `SELECT 1 FROM audit_logs WHERE action = 'church.activated'`)).toHaveLength(1);
  });

  it('asks who does it, and rejects a church that does not exist', async () => {
    const { churchId } = await pendingChurch('Iglesia Uno');

    await expect(activateChurch(owner, { churchId, operator: '  ' })).rejects.toBeInstanceOf(ChurchActivationError);
    await expect(activateChurch(owner, { churchId: '8b6d8f4e-6f43-4a53-9c1e-0d3a3f1b9a11', operator: 'eliab' })).rejects.toThrow('No hay una iglesia con ese id.');
    await expect(activateChurch(owner, { churchId: 'no-es-un-id', operator: 'eliab' })).rejects.toBeInstanceOf(ChurchActivationError);
    expect(await systemLog()).toEqual([]);
  });

  it('does not bring back a church that left', async () => {
    const { churchId } = await pendingChurch('Iglesia Uno');
    await inChurch(churchId, `UPDATE churches SET status = 'WITHDRAWN', withdrawn_at = now()`);

    await expect(activateChurch(owner, { churchId, operator: 'eliab' })).rejects.toThrow('Esta iglesia ya no usa Alfolí.');

    expect(await inChurch(churchId, `SELECT status::text FROM churches`)).toEqual([{ status: 'WITHDRAWN' }]);
  });
});
