import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { ChurchDetailsInput } from '@/domain/church-details';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { findChurchOfUser } from './churches';
import { createDb } from './db';
import { FlagOffError, flags } from './flags';
import { getChurchDetails, NotAllowedError, TreasuryError, updateChurchDetails } from './treasury';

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
});

const turnOn = (church: Church) => flags.set(owner, { key: 'church-details', enabled: true, churchId: church.churchId, operator: 'ops' });

const FULL: ChurchDetailsInput = {
  name: 'Iglesia A Renovada',
  nit: '900.123.456-7',
  city: 'Pereira',
  address: 'Carrera 1 # 2-3',
  phone: '606 555 0100',
  email: 'iglesia@ejemplo.test',
  representative: 'Pastor Ejemplo',
  contact: 'tesoreria@ejemplo.test',
};

const detailsLog = async (church: Church) => (await auditLog(church.churchId)).filter((entry) => entry.action === 'church.detailsChanged');

describe('with the flag off', () => {
  it('refuses to read and to write the details', async () => {
    await expect(getChurchDetails(db, a.treasurerId)).rejects.toBeInstanceOf(FlagOffError);
    await expect(updateChurchDetails(db, a.treasurerId, FULL)).rejects.toBeInstanceOf(FlagOffError);
    expect(await detailsLog(a)).toEqual([]);
  });

  it('refuses a church whose flag is off even when another has it on', async () => {
    await turnOn(b);

    await expect(updateChurchDetails(db, a.treasurerId, FULL)).rejects.toBeInstanceOf(FlagOffError);
    await expect(updateChurchDetails(db, b.treasurerId, FULL)).resolves.toBeDefined();
  });
});

describe('getChurchDetails', () => {
  beforeEach(async () => {
    await turnOn(a);
  });

  it('gives an old church its name, its status and empty details', async () => {
    const view = await getChurchDetails(db, a.treasurerId);

    expect(view).toEqual({
      status: 'ACTIVE',
      activeSince: expect.any(Date),
      withdrawnAt: null,
      details: { name: 'Iglesia A', nit: '', city: '', address: '', phone: '', email: '', representative: '', contact: '' },
    });
  });

  it('lets the pastor read the same', async () => {
    expect(await getChurchDetails(db, a.pastorId)).toEqual(await getChurchDetails(db, a.treasurerId));
  });
});

describe('updateChurchDetails', () => {
  beforeEach(async () => {
    await turnOn(a);
  });

  it('saves the details of the church and renames it', async () => {
    const saved = await updateChurchDetails(db, a.treasurerId, FULL);

    expect(saved).toEqual(FULL);
    expect((await getChurchDetails(db, a.treasurerId)).details).toEqual(FULL);
    expect(await findChurchOfUser(db, a.treasurerId)).toMatchObject({ name: 'Iglesia A Renovada' });
  });

  it('lets the NIT and the contact stay empty', async () => {
    const saved = await updateChurchDetails(db, a.treasurerId, { ...FULL, nit: '', contact: '' });

    expect(saved).toEqual({ ...FULL, nit: '', contact: '' });
    expect((await getChurchDetails(db, a.treasurerId)).details).toMatchObject({ nit: '', contact: '' });
  });

  it('records only what changed in the audit log, by the treasurer', async () => {
    await updateChurchDetails(db, a.treasurerId, FULL);
    await updateChurchDetails(db, a.treasurerId, { ...FULL, city: 'Cali', nit: '' });

    expect(await detailsLog(a)).toEqual([
      {
        userId: a.treasurerId,
        action: 'church.detailsChanged',
        entity: 'Church',
        entityId: a.churchId,
        before: { name: 'Iglesia A', nit: null, city: null, address: null, phone: null, email: null, representative: null, contact: null },
        after: {
          name: 'Iglesia A Renovada',
          nit: '900.123.456-7',
          city: 'Pereira',
          address: 'Carrera 1 # 2-3',
          phone: '606 555 0100',
          email: 'iglesia@ejemplo.test',
          representative: 'Pastor Ejemplo',
          contact: 'tesoreria@ejemplo.test',
        },
      },
      {
        userId: a.treasurerId,
        action: 'church.detailsChanged',
        entity: 'Church',
        entityId: a.churchId,
        before: { nit: '900.123.456-7', city: 'Pereira' },
        after: { nit: null, city: 'Cali' },
      },
    ]);
  });

  it('writes nothing when nothing changed', async () => {
    await updateChurchDetails(db, a.treasurerId, FULL);

    await updateChurchDetails(db, a.treasurerId, { ...FULL, city: ' Pereira ' });

    expect(await detailsLog(a)).toHaveLength(1);
  });

  it('rejects incomplete details with every message and saves nothing', async () => {
    const attempt = updateChurchDetails(db, a.treasurerId, { ...FULL, city: '', email: 'sin-arroba' });

    await expect(attempt).rejects.toBeInstanceOf(TreasuryError);
    await expect(attempt).rejects.toMatchObject({
      errors: ['Escriba la ciudad de la iglesia.', 'Escriba un correo completo, como iglesia@ejemplo.com.'],
    });
    expect((await getChurchDetails(db, a.treasurerId)).details.city).toBe('');
    expect(await detailsLog(a)).toEqual([]);
  });

  it('refuses the pastor', async () => {
    await expect(updateChurchDetails(db, a.pastorId, FULL)).rejects.toThrow(new NotAllowedError('Solo el tesorero puede hacer cambios.'));
    expect(await detailsLog(a)).toEqual([]);
  });

  it('never touches another church', async () => {
    await turnOn(b);
    await updateChurchDetails(db, a.treasurerId, FULL);

    expect((await getChurchDetails(db, b.treasurerId)).details).toEqual({
      name: 'Iglesia B',
      nit: '',
      city: '',
      address: '',
      phone: '',
      email: '',
      representative: '',
      contact: '',
    });
    expect(await detailsLog(b)).toEqual([]);
  });
});
