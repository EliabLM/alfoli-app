import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { ownerPool, appPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  asTreasurer,
  createFund,
  deleteFund,
  deleteLineItem,
  listLineItems,
  listFunds,
  NotAllowedError,
  renameFund,
  setFundActive,
  setFundRestricted,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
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
      expect.objectContaining({ name: 'General', kind: 'GENERAL' }),
      fund,
    ]);
    expect((await auditLog(a.churchId)).filter((entry) => entry.entity === 'Fund')).toEqual([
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

    await expect(attempt).rejects.toMatchObject({ errors: ['Ya hay un fondo con ese nombre. Use otro.'] });
    expect(await listFunds(db, a.treasurerId)).toHaveLength(2);
    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('does not let a pastor write, though the pastor sees the funds', async () => {
    const attempt = createFund(db, a.pastorId, { name: 'Protemplo' });

    await expect(attempt).rejects.toThrow(NotAllowedError);
    await expect(attempt).rejects.toMatchObject({ errors: ['Solo el tesorero puede hacer cambios.'] });
    expect(await listFunds(db, a.pastorId)).toHaveLength(2);
    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('does not let a user without a church write or read', async () => {
    await expect(createFund(db, 'usuario-sin-iglesia', { name: 'Protemplo' })).rejects.toThrow(NotAllowedError);
    await expect(listFunds(db, 'usuario-sin-iglesia')).rejects.toThrow(NotAllowedError);
  });
});

describe('changing a fund', () => {
  it('renames, deactivates, reactivates and restricts a fund, logging before and after each time', async () => {
    const { id } = await createFund(db, a.treasurerId, { name: 'Protemplo' });

    await renameFund(db, a.treasurerId, id, 'Pro templo');
    await setFundActive(db, a.treasurerId, id, false);
    await setFundActive(db, a.treasurerId, id, true);
    const fund = await setFundRestricted(db, a.treasurerId, id, true);

    expect(fund).toEqual({ id, name: 'Pro templo', kind: 'REGULAR', active: true, restricted: true });
    const base = { name: 'Protemplo', kind: 'REGULAR', active: true, restricted: false };
    const renamed = { ...base, name: 'Pro templo' };
    // Its line item has its own log (fund-catalog.int.test.ts).
    expect((await auditLog(a.churchId)).filter((entry) => entry.entity === 'Fund').slice(1)).toEqual([
      { userId: a.treasurerId, action: 'fund.renamed', entity: 'Fund', entityId: id, before: base, after: renamed },
      {
        userId: a.treasurerId,
        action: 'fund.deactivated',
        entity: 'Fund',
        entityId: id,
        before: renamed,
        after: { ...renamed, active: false },
      },
      {
        userId: a.treasurerId,
        action: 'fund.activated',
        entity: 'Fund',
        entityId: id,
        before: { ...renamed, active: false },
        after: renamed,
      },
      {
        userId: a.treasurerId,
        action: 'fund.restricted',
        entity: 'Fund',
        entityId: id,
        before: renamed,
        after: { ...renamed, restricted: true },
      },
    ]);
  });

  it('renames the Diezmo de diezmos and still knows it by its kind', async () => {
    const [titheOfTithes] = await listFunds(db, a.treasurerId);

    await renameFund(db, a.treasurerId, titheOfTithes.id, 'Diezmo de alabanzas');

    expect(await listFunds(db, a.treasurerId)).toContainEqual({ ...titheOfTithes, name: 'Diezmo de alabanzas', kind: 'TITHE_OF_TITHES' });
  });

  it('logs nothing when a change is rejected or changes nothing', async () => {
    const [titheOfTithes] = await listFunds(db, a.treasurerId);

    await expect(setFundActive(db, a.treasurerId, titheOfTithes.id, false)).rejects.toMatchObject({
      errors: ['El fondo Diezmo de diezmos no se puede desactivar.'],
    });
    await setFundRestricted(db, a.treasurerId, titheOfTithes.id, false);

    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('does not let a pastor rename, deactivate, restrict or delete', async () => {
    const [titheOfTithes] = await listFunds(db, a.treasurerId);

    for (const attempt of [
      () => renameFund(db, a.pastorId, titheOfTithes.id, 'Otro'),
      () => setFundActive(db, a.pastorId, titheOfTithes.id, false),
      () => setFundRestricted(db, a.pastorId, titheOfTithes.id, true),
      () => deleteFund(db, a.pastorId, titheOfTithes.id),
    ]) {
      await expect(attempt()).rejects.toThrow(NotAllowedError);
    }
    expect(await listFunds(db, a.pastorId)).toContainEqual(titheOfTithes);
    expect(await listFunds(db, a.pastorId)).toHaveLength(2);
  });
});

describe('deleteFund', () => {
  it('deletes a fund without entries and logs what it was', async () => {
    const { id } = await createFund(db, a.treasurerId, { name: 'Protemplo' });
    // It was born with its line item, which has to go first.
    await deleteLineItem(db, a.treasurerId, (await listLineItems(db, a.treasurerId)).find((item) => item.toFundId === id)!.id);

    await deleteFund(db, a.treasurerId, id);

    expect(await listFunds(db, a.treasurerId)).toHaveLength(2);
    expect((await auditLog(a.churchId)).filter((entry) => entry.entity === 'Fund').slice(1)).toEqual([
      {
        userId: a.treasurerId,
        action: 'fund.deleted',
        entity: 'Fund',
        entityId: id,
        before: { name: 'Protemplo', kind: 'REGULAR', active: true, restricted: false },
        after: null,
      },
    ]);
  });

  it('never deletes nor deactivates the fund General, which every church has from the start, and renames it', async () => {
    const general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;

    await expect(deleteFund(db, a.treasurerId, general.id)).rejects.toMatchObject({ errors: ['El fondo General no se puede borrar.'] });
    await expect(setFundActive(db, a.treasurerId, general.id, false)).rejects.toMatchObject({
      errors: ['El fondo General no se puede desactivar.'],
    });
    await renameFund(db, a.treasurerId, general.id, 'Fondo común');
    expect(await listFunds(db, a.treasurerId)).toContainEqual({ ...general, name: 'Fondo común' });
  });

  it('never deletes the Diezmo de diezmos', async () => {
    const [titheOfTithes] = await listFunds(db, a.treasurerId);

    await expect(deleteFund(db, a.treasurerId, titheOfTithes.id)).rejects.toMatchObject({
      errors: ['El fondo Diezmo de diezmos no se puede borrar.'],
    });
    expect(await listFunds(db, a.treasurerId)).toContainEqual(titheOfTithes);
  });
});

describe('a write that fails after logging', () => {
  it('leaves neither its changes nor its audit entry', async () => {
    const attempt = asTreasurer(db, a.treasurerId, async ({ tx, churchId, log }) => {
      const id = randomUUID();
      await tx.fund.create({ data: { id, churchId, name: 'A medias' } });
      await log({ action: 'fund.created', entity: 'Fund', entityId: id, after: { name: 'A medias' } });
      throw new Error('falla después de escribir');
    });

    await expect(attempt).rejects.toThrow('falla después de escribir');
    expect(await listFunds(db, a.treasurerId)).toHaveLength(2);
    expect(await auditLog(a.churchId)).toEqual([]);
  });
});

describe('with two churches', () => {
  let b: Church;
  let fundOfB: { id: string };

  beforeEach(async () => {
    b = await makeChurch(db, 'Iglesia B');
    fundOfB = await createFund(db, b.treasurerId, { name: 'Protemplo' });
  });

  it('each treasurer sees only the funds of their church', async () => {
    expect((await listFunds(db, a.treasurerId)).map((fund) => fund.name)).toEqual(['Diezmo de diezmos', 'General']);
    expect((await listFunds(db, b.pastorId)).map((fund) => fund.name)).toEqual(['Diezmo de diezmos', 'General', 'Protemplo']);
  });

  it('a treasurer cannot change or delete a fund of another church, even with its id', async () => {
    for (const attempt of [
      () => renameFund(db, a.treasurerId, fundOfB.id, 'Robado'),
      () => setFundActive(db, a.treasurerId, fundOfB.id, false),
      () => setFundRestricted(db, a.treasurerId, fundOfB.id, true),
      () => deleteFund(db, a.treasurerId, fundOfB.id),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ errors: ['El fondo no existe.'] });
    }

    expect(await listFunds(db, b.treasurerId)).toEqual([
      expect.objectContaining({ name: 'Diezmo de diezmos' }),
      expect.objectContaining({ name: 'General' }),
      { ...fundOfB, name: 'Protemplo', active: true, restricted: false, kind: 'REGULAR' },
    ]);
    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('creates a fund with a name the other church already uses, only in its own church', async () => {
    await createFund(db, a.treasurerId, { name: 'Protemplo' });

    expect((await listFunds(db, a.treasurerId)).map((fund) => fund.name)).toEqual(['Diezmo de diezmos', 'General', 'Protemplo']);
    expect((await auditLog(b.churchId)).filter((entry) => entry.entity === 'Fund')).toHaveLength(1);
  });
});
