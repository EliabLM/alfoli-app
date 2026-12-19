import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import { createChurch, findChurchOfUser, NewChurchError } from './churches';

const db = createDb(process.env.DATABASE_URL_APP!);

const input = {
  churchName: 'Iglesia Monte de Prueba',
  treasurer: { name: 'Ana Prueba', email: 'ana@ejemplo.test', password: 'clave-segura-123' },
};

async function countUsers(): Promise<number> {
  const { rows } = await ownerPool.query<{ total: number }>(`SELECT count(*)::int AS total FROM users`);
  return rows[0].total;
}

beforeEach(resetDatabase);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

describe('createChurch', () => {
  it('creates the church with its treasurer and the initial catalogs', async () => {
    const { churchId, userId } = await createChurch(db, input);

    expect(await findChurchOfUser(db, userId)).toEqual({
      id: churchId,
      name: 'Iglesia Monte de Prueba',
      role: 'TREASURER',
      status: 'ACTIVE',
      createdAt: expect.any(Date),
      withdrawnAt: null,
    });
    const catalogs = await asApp({ churchId }, async (client) => ({
      funds: (await client.query('SELECT name, kind FROM funds ORDER BY name')).rows,
      ministries: (await client.query('SELECT name, kind FROM ministries ORDER BY name')).rows,
      accounts: (await client.query('SELECT name, kind, active FROM money_accounts ORDER BY name')).rows,
      lineItems: (await client.query('SELECT name, kind, type, active FROM line_items ORDER BY name')).rows,
    }));
    expect(catalogs).toEqual({
      funds: [
        { name: 'Diezmo de diezmos', kind: 'TITHE_OF_TITHES' },
        { name: 'General', kind: 'GENERAL' },
      ],
      ministries: [
        { name: 'Administración', kind: 'ADMINISTRATION' },
      ],
      accounts: [
        { name: 'Efectivo', kind: 'CASH', active: true },
        { name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
      ],
      lineItems: [
        { name: 'Diezmo de diezmos', kind: 'TITHE_OF_TITHES', type: 'TRANSFER', active: true },
        { name: 'Nómina', kind: 'PAYROLL', type: 'PAYMENT', active: true },
        { name: 'Otros gastos', kind: 'OTHER_EXPENSES', type: 'PAYMENT', active: true },
      ],
    });
  });

  it('records the onboarding in the audit log, by the treasurer', async () => {
    const { churchId, userId } = await createChurch(db, input);

    const log = await asApp({ churchId }, async (client) => (await client.query(
      'SELECT user_id, action, entity, entity_id, before, after FROM audit_logs',
    )).rows);
    expect(log).toEqual([
      {
        user_id: userId,
        action: 'church.created',
        entity: 'Church',
        entity_id: churchId,
        before: null,
        after: {
          name: 'Iglesia Monte de Prueba',
          treasurerId: userId,
          funds: ['General', 'Diezmo de diezmos'],
          ministries: ['Administración'],
          accounts: ['Efectivo', 'Nequi del tesorero'],
          lineItems: ['Diezmo de diezmos', 'Nómina', 'Otros gastos'],
        },
      },
    ]);
  });

  it('rejects invalid data without saving anything', async () => {
    const attempt = createChurch(db, { ...input, treasurer: { ...input.treasurer, password: 'corta' } });

    await expect(attempt).rejects.toThrow(NewChurchError);
    await expect(attempt).rejects.toMatchObject({ errors: ['La clave debe tener al menos 8 caracteres.'] });
    expect(await countUsers()).toBe(0);
  });

  it('rejects an invalid name of the treasurer with the rule that failed', async () => {
    const attempt = createChurch(db, { ...input, treasurer: { ...input.treasurer, name: 'ana_prueba' } });

    await expect(attempt).rejects.toMatchObject({
      errors: ['El nombre solo puede llevar letras, espacios, guion y apóstrofo.'],
    });
    expect(await countUsers()).toBe(0);
  });

  it('rejects an email that already has a user', async () => {
    await createChurch(db, input);

    const attempt = createChurch(db, {
      churchName: 'Otra Iglesia de Prueba',
      treasurer: { ...input.treasurer, email: 'ANA@ejemplo.test' },
    });

    await expect(attempt).rejects.toMatchObject({ errors: ['Ya existe un usuario con el correo ana@ejemplo.test.'] });
    expect(await countUsers()).toBe(1);
  });
});

describe('createChurch con los datos de la iglesia', () => {
  const details = {
    nit: '',
    city: 'Pereira',
    address: 'Carrera 1 # 2-3',
    phone: '606 555 0100',
    email: 'iglesia@ejemplo.test',
    representative: 'Pastor Ejemplo',
    contact: 'tesoreria@ejemplo.test',
  };

  const stored = (churchId: string) =>
    asApp({ churchId }, async (client) =>
      (await client.query(
        `SELECT status::text, nit, city, address, phone, email, representative, contact, activated_at IS NOT NULL AS activated FROM churches`,
      )).rows,
    );

  it('creates an active church that knows since when', async () => {
    const { churchId } = await createChurch(db, input);

    expect(await stored(churchId)).toEqual([
      { status: 'ACTIVE', nit: null, city: null, address: null, phone: null, email: null, representative: null, contact: null, activated: true },
    ]);
  });

  it('saves the details when they are given', async () => {
    const { churchId } = await createChurch(db, { ...input, details });

    expect(await stored(churchId)).toEqual([
      { status: 'ACTIVE', nit: null, city: 'Pereira', address: 'Carrera 1 # 2-3', phone: '606 555 0100', email: 'iglesia@ejemplo.test', representative: 'Pastor Ejemplo', contact: 'tesoreria@ejemplo.test', activated: true },
    ]);
  });

  it('rejects incomplete details without saving anything', async () => {
    const attempt = createChurch(db, { ...input, details: { ...details, phone: '' } });

    await expect(attempt).rejects.toMatchObject({ errors: ['Escriba el teléfono de la iglesia.'] });
    expect(await countUsers()).toBe(0);
  });
});

describe('findChurchOfUser', () => {
  it('finds nothing for a user without a church', async () => {
    expect(await findChurchOfUser(db, 'usuario-sin-iglesia')).toBeNull();
  });
});
