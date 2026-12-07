import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church, type Church } from '@/test/church';
import { createDb } from './db';
import {
  createLineItem,
  createMinistry,
  deleteLineItem,
  deleteMinistry,
  listLineItems,
  listMinistries,
  NotAllowedError,
  renameLineItem,
  renameMinistry,
  setLineItemActive,
  setMinistryActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await church(db, 'Iglesia A');
  b = await church(db, 'Iglesia B');
});

type Api = {
  list: typeof listMinistries;
  create: typeof createMinistry;
  rename: typeof renameMinistry;
  setActive: typeof setMinistryActive;
  remove: typeof deleteMinistry;
};

/** Ministries and line items follow the same rules; each gets the same tests. */
const catalogs = [
  {
    noun: 'ministerio',
    entity: 'Ministry',
    prefix: 'ministry',
    api: { list: listMinistries, create: createMinistry, rename: renameMinistry, setActive: setMinistryActive, remove: deleteMinistry } as Api,
  },
  {
    noun: 'rubro',
    entity: 'LineItem',
    prefix: 'lineItem',
    api: { list: listLineItems, create: createLineItem, rename: renameLineItem, setActive: setLineItemActive, remove: deleteLineItem } as Api,
  },
];

describe.each(catalogs)('the $noun catalog', ({ noun, entity, prefix, api }) => {
  const names = async (userId: string, options?: { activeOnly?: boolean }) =>
    (await api.list(db, userId, options)).map((item) => item.name);
  /** Audit entries of this catalog only. */
  const log = async (churchId: string) => (await auditLog(churchId)).filter((entry) => entry.entity === entity);
  const snapshot = (name: string, active = true) =>
    expect.objectContaining({ name, active });

  it('lets the treasurer create, rename, deactivate and reactivate, logging each change', async () => {
    const { id } = await api.create(db, a.treasurerId, { name: 'Damas' });
    await api.rename(db, a.treasurerId, id, 'Damas unidas');
    await api.setActive(db, a.treasurerId, id, false);
    await api.setActive(db, a.treasurerId, id, true);

    expect(await names(a.treasurerId)).toContain('Damas unidas');
    expect(await log(a.churchId)).toEqual([
      expect.objectContaining({ userId: a.treasurerId, action: `${prefix}.created`, entityId: id, before: null, after: snapshot('Damas') }),
      expect.objectContaining({ action: `${prefix}.renamed`, entityId: id, before: snapshot('Damas'), after: snapshot('Damas unidas') }),
      expect.objectContaining({ action: `${prefix}.deactivated`, before: snapshot('Damas unidas'), after: snapshot('Damas unidas', false) }),
      expect.objectContaining({ action: `${prefix}.activated`, before: snapshot('Damas unidas', false), after: snapshot('Damas unidas') }),
    ]);
  });

  it('does not offer a deactivated item for new movements, but the treasurer still manages it', async () => {
    const { id } = await api.create(db, a.treasurerId, { name: 'Damas' });
    await api.setActive(db, a.treasurerId, id, false);

    expect(await names(a.treasurerId, { activeOnly: true })).not.toContain('Damas');
    expect(await names(a.treasurerId)).toContain('Damas');
  });

  it('rejects a repeated name without saving or logging it', async () => {
    await api.create(db, a.treasurerId, { name: 'Damas' });

    await expect(api.create(db, a.treasurerId, { name: 'damas' })).rejects.toMatchObject({
      errors: [`Ya existe un ${noun} con el nombre «Damas».`],
    });
    expect(await log(a.churchId)).toHaveLength(1);
  });

  it('logs nothing when a change changes nothing', async () => {
    const { id } = await api.create(db, a.treasurerId, { name: 'Damas' });

    await api.setActive(db, a.treasurerId, id, true);
    await api.rename(db, a.treasurerId, id, 'Damas');

    expect(await log(a.churchId)).toHaveLength(1);
  });

  it('deletes one without movements and logs what it was', async () => {
    const { id } = await api.create(db, a.treasurerId, { name: 'Damas' });

    await api.remove(db, a.treasurerId, id);

    expect(await names(a.treasurerId)).not.toContain('Damas');
    expect((await log(a.churchId)).at(-1)).toMatchObject({ action: `${prefix}.deleted`, entityId: id, before: snapshot('Damas'), after: null });
  });

  it('does not let a pastor write, though the pastor reads', async () => {
    const { id } = await api.create(db, a.treasurerId, { name: 'Damas' });

    for (const attempt of [
      () => api.create(db, a.pastorId, { name: 'Otro' }),
      () => api.rename(db, a.pastorId, id, 'Otro'),
      () => api.setActive(db, a.pastorId, id, false),
      () => api.remove(db, a.pastorId, id),
    ]) {
      await expect(attempt()).rejects.toThrow(NotAllowedError);
    }
    expect(await names(a.pastorId)).toContain('Damas');
    expect(await log(a.churchId)).toHaveLength(1);
  });

  it('keeps one church apart from the other', async () => {
    const mine = await api.create(db, a.treasurerId, { name: 'Damas' });
    const theirs = await api.create(db, b.treasurerId, { name: 'Caballeros' });

    expect(await names(a.treasurerId)).toContain('Damas');
    expect(await names(a.treasurerId)).not.toContain('Caballeros');
    for (const attempt of [
      () => api.rename(db, a.treasurerId, theirs.id, 'Robado'),
      () => api.setActive(db, a.treasurerId, theirs.id, false),
      () => api.remove(db, a.treasurerId, theirs.id),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ errors: [`El ${noun} no existe.`] });
    }
    // The same name is free in the other church.
    await api.create(db, b.treasurerId, { name: 'Damas' });
    expect(await names(b.treasurerId)).toEqual(expect.arrayContaining(['Caballeros', 'Damas']));
    expect(mine.id).not.toBe(theirs.id);
  });
});

describe('the ministry Administración', () => {
  it('exists from the start and is found by kind: it can be renamed but never deactivated or deleted', async () => {
    const [administration] = await listMinistries(db, a.treasurerId);
    expect(administration).toMatchObject({ name: 'Administración', active: true, protected: true });

    await renameMinistry(db, a.treasurerId, administration.id, 'Gastos generales');

    await expect(setMinistryActive(db, a.treasurerId, administration.id, false)).rejects.toMatchObject({
      errors: ['El ministerio Gastos generales no se puede desactivar.'],
    });
    await expect(deleteMinistry(db, a.treasurerId, administration.id)).rejects.toMatchObject({
      errors: ['El ministerio Gastos generales no se puede borrar.'],
    });
    expect(await listMinistries(db, a.treasurerId)).toContainEqual({ ...administration, name: 'Gastos generales' });
  });

  it('a new ministry is not protected', async () => {
    expect(await createMinistry(db, a.treasurerId, { name: 'Damas' })).toMatchObject({ protected: false });
  });
});

describe('the ministry of praise', () => {
  const praiseOf = async (church: Church) =>
    (await listMinistries(db, church.treasurerId)).find((ministry) => ministry.kind === 'PRAISE')!;

  it('exists from the start: it can be renamed but never deactivated or deleted', async () => {
    const praise = await praiseOf(a);
    expect(praise).toMatchObject({ name: 'Alabanzas', active: true, protected: true });

    await renameMinistry(db, a.treasurerId, praise.id, 'Música');

    await expect(setMinistryActive(db, a.treasurerId, praise.id, false)).rejects.toMatchObject({
      errors: ['El ministerio Música no se puede desactivar.'],
    });
    await expect(deleteMinistry(db, a.treasurerId, praise.id)).rejects.toMatchObject({
      errors: ['El ministerio Música no se puede borrar.'],
    });
    expect(await praiseOf(a)).toEqual({ ...praise, name: 'Música' });
  });

  it('is only one per church, even for the database', async () => {
    const insert = asApp({ churchId: a.churchId }, (client) =>
      client.query(`INSERT INTO ministries (id, church_id, name, kind) VALUES ($1, $2, 'Coro', 'PRAISE')`, [
        randomUUID(),
        a.churchId,
      ]),
    );

    await expect(insert).rejects.toThrow('ministries_one_praise_per_church');
    expect(await praiseOf(b)).toMatchObject({ name: 'Alabanzas' });
  });
});

describe('line items start empty', () => {
  it('has none until the treasurer creates them', async () => {
    expect(await listLineItems(db, a.treasurerId)).toEqual([]);
  });
});
