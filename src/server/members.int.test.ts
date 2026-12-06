import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church, type Church } from '@/test/church';
import { createDb } from './db';
import { createMember, listMembers, NotAllowedError, setMemberActive, updateMember } from './treasury';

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

const names = async (userId: string, options?: { activeOnly?: boolean; query?: string }) =>
  (await listMembers(db, userId, options)).map((member) => member.name);
const log = async (churchId: string) => (await auditLog(churchId)).filter((entry) => entry.entity === 'Member');

describe('members', () => {
  it('lets the treasurer create, edit, deactivate and reactivate, logging each change with ids only', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    await updateMember(db, a.treasurerId, id, { name: 'Ana Gómez Ruiz', type: 'FAMILY' });
    await setMemberActive(db, a.treasurerId, id, false);
    await setMemberActive(db, a.treasurerId, id, true);

    expect(await listMembers(db, a.treasurerId)).toEqual([
      { id, name: 'Ana Gómez Ruiz', type: 'FAMILY', active: true },
    ]);
    expect(await log(a.churchId)).toEqual([
      expect.objectContaining({ userId: a.treasurerId, action: 'member.created', entityId: id, before: null, after: { type: 'PERSON', active: true } }),
      expect.objectContaining({ action: 'member.updated', entityId: id, before: { type: 'PERSON', active: true }, after: { type: 'FAMILY', active: true } }),
      expect.objectContaining({ action: 'member.deactivated', entityId: id, before: { type: 'FAMILY', active: true }, after: { type: 'FAMILY', active: false } }),
      expect.objectContaining({ action: 'member.activated', entityId: id, before: { type: 'FAMILY', active: false }, after: { type: 'FAMILY', active: true } }),
    ]);
    // Personal data never reaches the append-only log (decision on the review of #28).
    expect(JSON.stringify(await auditLog(a.churchId))).not.toMatch(/Ana|Gómez|Ruiz/);
  });

  it('logs a rename that keeps the type, so the change is not lost', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    await updateMember(db, a.treasurerId, id, { name: 'Ana Pérez', type: 'PERSON' });

    expect((await log(a.churchId)).map((entry) => entry.action)).toEqual(['member.created', 'member.updated']);
  });

  it('logs nothing when a change changes nothing', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    await setMemberActive(db, a.treasurerId, id, true);
    await updateMember(db, a.treasurerId, id, { name: 'Ana Gómez', type: 'PERSON' });

    expect(await log(a.churchId)).toHaveLength(1);
  });

  it('finds by part of the name, ignoring accents, and hides deactivated ones for new tithes', async () => {
    await createMember(db, a.treasurerId, { name: 'Galvis Mora', type: 'FAMILY' });
    await createMember(db, a.treasurerId, { name: 'Ruth Galván', type: 'PERSON' });
    const old = await createMember(db, a.treasurerId, { name: 'Gómez Díaz', type: 'FAMILY' });
    await setMemberActive(db, a.treasurerId, old.id, false);

    expect(await names(a.treasurerId, { query: 'galv' })).toEqual(['Galvis Mora', 'Ruth Galván']);
    expect(await names(a.treasurerId, { query: 'gomez', activeOnly: true })).toEqual([]);
    // The history keeps the deactivated member.
    expect(await names(a.treasurerId, { query: 'gomez' })).toEqual(['Gómez Díaz']);
  });

  it('rejects a repeated name, whatever the capitals, without saving or logging it', async () => {
    await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });

    await expect(createMember(db, a.treasurerId, { name: 'ana gómez', type: 'PERSON' })).rejects.toMatchObject({
      errors: ['Ya existe un miembro con el nombre «Ana Gómez».'],
    });
    expect(await log(a.churchId)).toHaveLength(1);
  });

  it('does not let a pastor write, though the pastor reads', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });

    for (const attempt of [
      () => createMember(db, a.pastorId, { name: 'Otra', type: 'PERSON' }),
      () => updateMember(db, a.pastorId, id, { name: 'Otra', type: 'PERSON' }),
      () => setMemberActive(db, a.pastorId, id, false),
    ]) {
      await expect(attempt()).rejects.toThrow(NotAllowedError);
    }
    expect(await names(a.pastorId)).toEqual(['Ana Gómez']);
    expect(await log(a.churchId)).toHaveLength(1);
  });

  it('keeps one church apart from the other', async () => {
    await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    const theirs = await createMember(db, b.treasurerId, { name: 'Caleb Ríos', type: 'PERSON' });

    expect(await names(a.treasurerId)).toEqual(['Ana Gómez']);
    expect(await names(a.treasurerId, { query: 'caleb' })).toEqual([]);
    for (const attempt of [
      () => updateMember(db, a.treasurerId, theirs.id, { name: 'Robado', type: 'PERSON' }),
      () => setMemberActive(db, a.treasurerId, theirs.id, false),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ errors: ['El miembro no existe.'] });
    }
    // The same name is free in the other church.
    await createMember(db, b.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    expect(await names(b.treasurerId)).toEqual(['Ana Gómez', 'Caleb Ríos']);
  });
});

describe('the members table (row level security)', () => {
  it('shows each church only its own rows, and none without a church', async () => {
    await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    await createMember(db, b.treasurerId, { name: 'Caleb Ríos', type: 'PERSON' });

    const seenBy = (churchId?: string) =>
      asApp({ churchId }, async (client) => (await client.query('SELECT name FROM members')).rows.map((r) => r.name));
    expect(await seenBy(a.churchId)).toEqual(['Ana Gómez']);
    expect(await seenBy(b.churchId)).toEqual(['Caleb Ríos']);
    expect(await seenBy()).toEqual([]);
  });

  it('refuses a row for another church and an update across churches', async () => {
    await expect(
      asApp({ churchId: a.churchId }, (client) =>
        client.query(`INSERT INTO members (id, church_id, name, type) VALUES ($1, $2, 'Intruso', 'PERSON')`, [
          randomUUID(),
          b.churchId,
        ]),
      ),
    ).rejects.toThrow(/row-level security/);

    const theirs = await createMember(db, b.treasurerId, { name: 'Caleb Ríos', type: 'PERSON' });
    const { rowCount } = await asApp({ churchId: a.churchId }, (client) =>
      client.query(`UPDATE members SET name = 'Robado' WHERE id = $1`, [theirs.id]),
    );
    expect(rowCount).toBe(0);
  });
});
