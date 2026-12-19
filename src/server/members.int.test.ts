import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church, type Church } from '@/test/church';
import { createDb } from './db';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  closeReconciliation,
  createMember,
  getMemberPage,
  listFunds,
  listMemberSummaries,
  listMembers,
  NotAllowedError,
  openReconciliation,
  recordIncome,
  reverseEntry,
  setMemberActive,
  TreasuryError,
  updateMember,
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
      { id, name: 'Ana Gómez Ruiz', type: 'FAMILY', active: true, claimSince: null },
    ]);
    expect(await log(a.churchId)).toEqual([
      expect.objectContaining({ userId: a.treasurerId, action: 'member.created', entityId: id, before: null, after: { type: 'PERSON', active: true } }),
      expect.objectContaining({ action: 'member.updated', entityId: id, before: { type: 'PERSON', active: true }, after: { type: 'FAMILY', active: true } }),
      expect.objectContaining({ action: 'member.deactivated', entityId: id, before: { type: 'FAMILY', active: true }, after: { type: 'FAMILY', active: false } }),
      expect.objectContaining({ action: 'member.activated', entityId: id, before: { type: 'FAMILY', active: false }, after: { type: 'FAMILY', active: true } }),
    ]);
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
    expect(await names(a.treasurerId, { query: 'gomez' })).toEqual(['Gómez Díaz']);
  });

  it('rejects a repeated name, ignoring capitals, accents and spaces, and logs nothing for it', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    const other = await createMember(db, a.treasurerId, { name: 'Caleb Ríos', type: 'PERSON' });

    await expect(createMember(db, a.treasurerId, { name: '  ana   GOMEZ ', type: 'FAMILY' })).rejects.toMatchObject({
      errors: ['Ya hay un miembro con ese nombre.'],
    });
    await expect(updateMember(db, a.treasurerId, other.id, { name: 'ana gomez', type: 'PERSON' })).rejects.toBeInstanceOf(
      TreasuryError,
    );
    expect(await names(a.treasurerId)).toEqual(['Ana Gómez', 'Caleb Ríos']);
    expect((await log(a.churchId)).map((entry) => entry.action)).toEqual(['member.created', 'member.created']);
    await expect(createMember(db, b.treasurerId, { name: 'Ana Gómez', type: 'PERSON' })).resolves.toBeDefined();
    expect(id).toBeDefined();
  });

  it('rejects a name that breaks the rule, at creation and at a rename, saying which rule, and logs nothing for it', async () => {
    const ana = await createMember(db, a.treasurerId, { name: '  Ana   Gómez ', type: 'PERSON' });

    await expect(createMember(db, a.treasurerId, { name: 'Ana 2', type: 'PERSON' })).rejects.toMatchObject({
      errors: ['El nombre no puede llevar números.'],
    });
    await expect(updateMember(db, a.treasurerId, ana.id, { name: 'Ana ©', type: 'PERSON' })).rejects.toMatchObject({
      errors: ['El nombre solo puede llevar letras, espacios, guion y apóstrofo.'],
    });
    expect(await names(a.treasurerId)).toEqual(['Ana Gómez']);
    expect((await log(a.churchId)).map((entry) => entry.action)).toEqual(['member.created']);
  });

  it('says the repeated member is deactivated, and activating it leaves one member, logged', async () => {
    const old = await createMember(db, a.treasurerId, { name: 'Gómez Díaz', type: 'FAMILY' });
    await setMemberActive(db, a.treasurerId, old.id, false);

    await expect(createMember(db, a.treasurerId, { name: 'gomez diaz', type: 'FAMILY' })).rejects.toMatchObject({
      errors: ['Ya hay un miembro con ese nombre, desactivado. Actívelo en vez de crearlo de nuevo.'],
    });
    await setMemberActive(db, a.treasurerId, old.id, true);

    expect(await listMembers(db, a.treasurerId)).toEqual([{ ...old, active: true }]);
    expect((await log(a.churchId)).map((entry) => entry.action)).toEqual([
      'member.created',
      'member.deactivated',
      'member.activated',
    ]);
  });

  it('gives a clear error, not a crash, when two tabs create the same name at once', async () => {
    const attempts = await Promise.allSettled([
      createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' }),
      createMember(db, a.treasurerId, { name: 'ana gómez', type: 'PERSON' }),
    ]);

    const rejected = attempts.filter((attempt): attempt is PromiseRejectedResult => attempt.status === 'rejected');
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(TreasuryError);
    expect((rejected[0].reason as TreasuryError).errors).toEqual(['Ya hay un miembro con ese nombre.']);
    expect(await names(a.treasurerId)).toHaveLength(1);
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

describe('the names of members in the database itself', () => {
  const insert = (churchId: string, name: string) =>
    asApp({ churchId }, (client) =>
      client.query(`INSERT INTO members (id, church_id, name, type) VALUES (gen_random_uuid(), $1, $2, 'PERSON')`, [
        churchId,
        name,
      ]),
    );

  it('are unique per church whatever the capitals, accents and spaces', async () => {
    await insert(a.churchId, 'Ana Gómez');

    for (const repeated of ['ana gómez', 'Ana Gomez', ' ANA   GÓMEZ ']) {
      await expect(insert(a.churchId, repeated)).rejects.toMatchObject({ code: '23505' });
    }
    await expect(insert(a.churchId, 'Ana Gómez Ruiz')).resolves.toBeDefined();
    await expect(insert(b.churchId, 'ana gómez')).resolves.toBeDefined();
  });

  it('fold every accent the way the domain does, not only the Spanish ones (#114)', async () => {
    await insert(a.churchId, 'DIAZ PEREZ');
    await insert(a.churchId, 'João Çelik');
    await insert(a.churchId, 'Zoë Åberg');

    for (const repeated of [
      'Díaz Pérez',
      'JOAO CELIK',
      'zoe aberg',
      'Joa\u0303o C\u0327elik',
    ]) {
      await expect(insert(a.churchId, repeated)).rejects.toMatchObject({ code: '23505' });
    }
  });
});

describe('the migration that makes member names unique', () => {
  it('does not fail with repeated names already saved: it renames the later ones and keeps every member', async () => {
    const sql = readFileSync(
      join(process.cwd(), 'prisma/migrations/20261207100000_unique_member_names/migration.sql'),
      'utf8',
    );
    const client = await ownerPool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DROP INDEX members_church_id_normalized_name_key');
      await client.query('ALTER TABLE members NO FORCE ROW LEVEL SECURITY');
      const old = `INSERT INTO members (id, church_id, name, type, active, created_at) VALUES (gen_random_uuid(), $1, $2, 'PERSON', $3, $4)`;
      await client.query(old, [a.churchId, 'Ana Gómez', true, '2026-01-01']);
      await client.query(old, [a.churchId, 'ana gomez', false, '2026-02-01']);
      await client.query(old, [a.churchId, ' ANA  GÓMEZ', true, '2026-03-01']);
      await client.query(old, [a.churchId, 'Caleb Ríos', true, '2026-01-01']);
      await client.query(old, [b.churchId, 'Ana Gómez', true, '2026-01-01']);

      await client.query(sql);

      expect((await client.query(`SELECT relforcerowsecurity FROM pg_class WHERE relname = 'members'`)).rows[0]).toEqual({
        relforcerowsecurity: true,
      });
      await client.query('ALTER TABLE members NO FORCE ROW LEVEL SECURITY');
      const namesOf = async (churchId: string) =>
        (await client.query(`SELECT name, active FROM members WHERE church_id = $1 ORDER BY created_at, name`, [churchId])).rows.map(
          (row) => [row.name, row.active],
        );
      expect(await namesOf(a.churchId)).toEqual([
        ['Ana Gómez', true],
        ['Caleb Ríos', true],
        ['ana gomez (2)', false],
        ['ANA GÓMEZ (3)', true],
      ]);
      expect(await namesOf(b.churchId)).toEqual([['Ana Gómez', true]]);
      await client.query('ROLLBACK');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });
});

describe('listMemberSummaries', () => {
  it('adds how many tithes each member has, the date of the last one and what they gave in all', async () => {
    const tithes = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    const caleb = await createMember(db, a.treasurerId, { name: 'Caleb Ríos', type: 'PERSON' });
    const tithe = (memberId: string, date: string) =>
      recordIncome(db, a.treasurerId, { date, concept: '', amount: '50.000', fundId: tithes.id, incomeClass: 'TITHE', accountId: a.cashId, memberId });
    await tithe(ana.id, '2026-11-15');
    await tithe(ana.id, '2026-12-06');
    await tithe(ana.id, '2026-11-29');

    expect(await listMemberSummaries(db, a.pastorId)).toEqual([
      { ...ana, titheCount: 3, lastTitheOn: '2026-12-06', total: 15_000_000n },
      { ...caleb, titheCount: 0, lastTitheOn: null, total: 0n },
    ]);
    expect(await listMemberSummaries(db, b.treasurerId)).toEqual([]);
  });
});

describe('a company (issue 336)', () => {
  it('is created, gets a tithe, and is seen only by its church, without touching the members that were there', async () => {
    const general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    const galvis = await createMember(db, a.treasurerId, { name: 'Galvis Mora', type: 'FAMILY' });

    const company = await createMember(db, a.treasurerId, { name: 'Ferretería El Tornillo', type: 'COMPANY' });
    await recordIncome(db, a.treasurerId, { date: '2026-12-06', concept: '', amount: '50.000', fundId: general.id, incomeClass: 'TITHE', accountId: a.cashId, memberId: company.id });

    expect(await listMemberSummaries(db, a.pastorId)).toEqual([
      { ...ana, titheCount: 0, lastTitheOn: null, total: 0n },
      { id: company.id, name: 'Ferretería El Tornillo', type: 'COMPANY', active: true, claimSince: null, titheCount: 1, lastTitheOn: '2026-12-06', total: 5_000_000n },
      { ...galvis, titheCount: 0, lastTitheOn: null, total: 0n },
    ]);
    expect(await listMembers(db, a.treasurerId, { query: 'tornillo', activeOnly: true })).toEqual([company]);
    expect(await listMembers(db, b.treasurerId)).toEqual([]);
    expect((await log(a.churchId)).at(-1)).toMatchObject({ action: 'member.created', entityId: company.id, after: { type: 'COMPANY', active: true } });
  });
});

describe('the name of a company (issue 336)', () => {
  const create = (name: string, type: string) => createMember(db, a.treasurerId, { name, type });
  const names = ['Ferretería El Tornillo S.A.S.', 'Ferretería El Tornillo 2000', 'Gómez & Hijos'];

  it.each(names)('saves «%s»', async (name) => {
    expect(await create(name, 'COMPANY')).toMatchObject({ name, type: 'COMPANY' });
    expect(await listMembers(db, a.pastorId)).toEqual([expect.objectContaining({ name, type: 'COMPANY' })]);
  });

  it('refuses a name without letters', async () => {
    await expect(create('2000 & 30.', 'COMPANY')).rejects.toMatchObject({ errors: ['El nombre debe tener al menos una letra.'] });
    expect(await listMembers(db, a.treasurerId)).toEqual([]);
  });

  it.each(['PERSON', 'FAMILY'].flatMap((type) => names.map((name) => [name, type])))('refuses «%s» for %s', async (name, type) => {
    await expect(create(name, type)).rejects.toBeInstanceOf(TreasuryError);
    expect(await listMembers(db, a.treasurerId)).toEqual([]);
  });

  it('is unique ignoring capitals and accents', async () => {
    await create('Ferretería El Tornillo S.A.S.', 'COMPANY');
    await expect(create('FERRETERIA EL TORNILLO S.A.S.', 'COMPANY')).rejects.toMatchObject({ errors: ['Ya hay un miembro con ese nombre.'] });
  });

  it.each(['PERSON', 'FAMILY'])('refuses to turn it into %s while the name does not fit, and leaves no trace', async (type) => {
    const company = await create('Gómez & Hijos', 'COMPANY');
    await expect(updateMember(db, a.treasurerId, company.id, { name: company.name, type })).rejects.toMatchObject({
      errors: ['Ese nombre solo vale para una empresa: el de una persona o una familia no lleva números, punto ni «&». Cambie el nombre o deje el tipo en Empresa.'],
    });
    expect(await listMembers(db, a.treasurerId)).toEqual([company]);
    expect((await log(a.churchId)).map((entry) => entry.action)).toEqual(['member.created']);
  });

  it('turns it into a family once the name fits', async () => {
    const company = await create('Gómez & Hijos', 'COMPANY');
    expect(await updateMember(db, a.treasurerId, company.id, { name: 'Gómez Ruiz', type: 'FAMILY' })).toEqual({ ...company, name: 'Gómez Ruiz', type: 'FAMILY' });
  });
});

describe('tithe figures of a member without the reversed ones', () => {
  const general = async () => (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  const give = async (memberId: string, date: string, incomeClass: 'TITHE' | 'OFFERING' = 'TITHE') =>
    recordIncome(db, a.treasurerId, {
      date,
      concept: '',
      amount: '50.000',
      fundId: await general(),
      incomeClass,
      accountId: a.cashId,
      memberId,
    });
  const reverse = (id: string) => reverseEntry(db, a.treasurerId, id, { reason: 'Se anotó dos veces.' }, new Date('2026-12-20T15:00:00Z'));
  const close = async (when: string) => {
    const { id } = await openReconciliation(db, a.treasurerId, new Date(when));
    await closeReconciliation(db, a.treasurerId, { reconciliationId: id, attendeeIds: [a.treasurerId] });
  };
  const figuresOf = async (id: string) => {
    const row = (await listMemberSummaries(db, a.pastorId)).find((member) => member.id === id)!;
    return { titheCount: row.titheCount, lastTitheOn: row.lastTitheOn, total: row.total };
  };

  it('does not count a tithe whose reversal is still pending', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    await give(ana.id, '2026-11-15');
    const last = await give(ana.id, '2026-12-06');
    await close('2026-12-08T20:00:00Z');
    await reverse(last.id);

    expect(await figuresOf(ana.id)).toEqual({ titheCount: 1, lastTitheOn: '2026-11-15', total: 5_000_000n });
  });

  it('does not count a tithe whose reversal is already reconciled', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    await give(ana.id, '2026-11-15');
    const last = await give(ana.id, '2026-12-06');
    await close('2026-12-08T20:00:00Z');
    await reverse(last.id);
    await close('2026-12-22T20:00:00Z');

    expect(await figuresOf(ana.id)).toEqual({ titheCount: 1, lastTitheOn: '2026-11-15', total: 5_000_000n });
  });

  it('takes the last tithe that was not reversed even if an earlier one was reversed after it', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    const first = await give(ana.id, '2026-11-01');
    await give(ana.id, '2026-11-22');
    await close('2026-12-08T20:00:00Z');
    await reverse(first.id);

    expect(await figuresOf(ana.id)).toEqual({ titheCount: 1, lastTitheOn: '2026-11-22', total: 5_000_000n });
  });

  it('shows no tithes and no date when every one was reversed', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    const only = await give(ana.id, '2026-11-15');
    await close('2026-12-08T20:00:00Z');
    await reverse(only.id);

    expect(await figuresOf(ana.id)).toEqual({ titheCount: 0, lastTitheOn: null, total: 0n });
  });

  it('adds the offering to the total only, and the page figures are net for its own rows', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    const caleb = await createMember(db, a.treasurerId, { name: 'Caleb Ríos', type: 'PERSON' });
    for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      await createMember(db, a.treasurerId, { name: `Relleno ${letter}`, type: 'PERSON' });
    }
    await give(ana.id, '2026-11-15');
    await give(ana.id, '2026-12-06', 'OFFERING');
    const calebs = await give(caleb.id, '2026-10-04');
    await close('2026-12-08T20:00:00Z');
    await reverse(calebs.id);

    const { page } = await getMemberPage(db, a.pastorId);

    expect(page.rows).toHaveLength(28);
    expect(page.rows.slice(0, 2)).toEqual([
      { ...ana, titheCount: 1, lastTitheOn: '2026-11-15', total: 10_000_000n },
      { ...caleb, titheCount: 0, lastTitheOn: null, total: 0n },
    ]);
  });

  it('totals the offerings of a member who never gave a tithe, and shows nothing for a reversed one that is reconciled', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    const caleb = await createMember(db, a.treasurerId, { name: 'Caleb Ríos', type: 'PERSON' });
    await give(ana.id, '2026-11-15', 'OFFERING');
    const calebs = await give(caleb.id, '2026-10-04', 'OFFERING');
    await close('2026-12-08T20:00:00Z');
    await reverse(calebs.id);
    await close('2026-12-22T20:00:00Z');

    expect(await figuresOf(ana.id)).toEqual({ titheCount: 0, lastTitheOn: null, total: 5_000_000n });
    expect(await figuresOf(caleb.id)).toEqual({ titheCount: 0, lastTitheOn: null, total: 0n });
  });
});
