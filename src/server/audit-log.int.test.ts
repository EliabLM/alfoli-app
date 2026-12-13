import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { changeName } from './profile';
import {
  createFund,
  createMember,
  createMinistry,
  editEntry,
  getAuditEntry,
  listAuditLog,
  listFunds,
  listMinistries,
  NotAllowedError,
  recordExpense,
  renameFund,
  setMemberActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
});

const expense = (fundId: string, ministryId: string, extra: Record<string, unknown> = {}) => ({
  date: '2026-12-08',
  concept: 'Pago del aseo del templo',
  amount: '120.000',
  fundId,
  accountId: a.cashId,
  ministryId,
  lineItemId: '',
  relatedParty: false,
  ...extra,
});

const rows = async (userId: string) => (await listAuditLog(db, userId)).rows.filter((row) => row.action !== 'church.created');

describe('listAuditLog', () => {
  it('shows who did what and when, newest first, with the ids resolved to names', async () => {
    const offerings = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
    const [ministry] = await listMinistries(db, a.treasurerId);
    const saved = await recordExpense(db, a.treasurerId, expense(offerings.id, ministry.id));
    await editEntry(db, a.treasurerId, saved.id, expense(offerings.id, ministry.id, { amount: '150.000', accountId: a.nequiId }));

    const [edited, created] = await rows(a.treasurerId);

    expect(edited).toMatchObject({
      who: { name: 'Tesorero Iglesia A', role: 'TREASURER' },
      action: 'entry.updated',
      label: { sentence: 'editó un gasto', title: 'Gasto editado', tone: 'edit' },
      what: 'Pago del aseo del templo',
      changes: [
        { field: 'Monto', before: '$120.000', after: '$150.000' },
        { field: 'Cuenta', before: 'Efectivo', after: 'Nequi del tesorero' },
      ],
    });
    expect(edited.at).toBeInstanceOf(Date);
    expect(created).toMatchObject({ action: 'entry.created', label: { sentence: 'registró un gasto' } });
    expect(created.changes).toContainEqual({ field: 'Fondo', before: null, after: 'General' });
    expect(created.changes).toContainEqual({ field: 'Ministerio', before: null, after: ministry.name });
  });

  it('resolves a member to its name from the catalog, since the log keeps ids only', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Rincón Ortega', type: 'FAMILY' });
    await setMemberActive(db, a.treasurerId, id, false);

    const [deactivated, created] = await rows(a.treasurerId);

    expect(deactivated).toMatchObject({
      label: { sentence: 'desactivó un miembro' },
      what: 'Rincón Ortega',
      changes: [{ field: 'Estado', before: 'Activo', after: 'Desactivado' }],
    });
    expect(created).toMatchObject({ what: 'Rincón Ortega', changes: [{ field: 'Tipo', before: null, after: 'Familia' }, { field: 'Estado', before: null, after: 'Activo' }] });
  });

  it('does not call a new ministry a fund', async () => {
    await createMinistry(db, a.treasurerId, { name: 'Intercesión' });

    const [created] = await rows(a.treasurerId);

    expect(created.changes).toEqual([
      { field: 'Nombre', before: null, after: 'Intercesión' },
      { field: 'Estado', before: null, after: 'Activo' },
    ]);
  });

  it('keeps the real order of entries written in one transaction, even with the same instant', async () => {
    const at = '2026-12-13T15:00:00.000Z';
    await asApp({ churchId: a.churchId }, async (client) => {
      for (const action of ['fund.created', 'fund.renamed', 'fund.deleted']) {
        await client.query(
          `INSERT INTO audit_logs (id, church_id, user_id, action, entity, entity_id, created_at) VALUES ($1, $2, $3, $4, 'Fund', $5, $6)`,
          [randomUUID(), a.churchId, a.treasurerId, action, randomUUID(), at],
        );
      }
    });

    const actions = (await rows(a.treasurerId)).map((row) => row.action);

    expect(actions).toEqual(['fund.deleted', 'fund.renamed', 'fund.created']);
  });

  it('a pastor reads the log of their church too', async () => {
    await renameFund(db, a.treasurerId, (await createFund(db, a.treasurerId, { name: 'Obras' })).id, 'Obras mayores');

    const [renamed] = await rows(a.pastorId);

    expect(renamed).toMatchObject({ label: { sentence: 'renombró un fondo' }, what: 'Obras mayores', changes: [{ field: 'Nombre', before: 'Obras', after: 'Obras mayores' }] });
  });

  it('a church never sees the log of another (RLS)', async () => {
    await createFund(db, a.treasurerId, { name: 'Solo de A' });
    await createFund(db, b.treasurerId, { name: 'Solo de B' });

    for (const [viewer, own, other] of [[a, 'Solo de A', 'Solo de B'], [b, 'Solo de B', 'Solo de A']] as const) {
      for (const userId of [viewer.treasurerId, viewer.pastorId]) {
        const seen = (await listAuditLog(db, userId, { size: 100 })).rows;
        expect(seen.map((row) => row.what)).toContain(own);
        expect(seen.map((row) => row.what)).not.toContain(other);
      }
    }
  });

  it('a user with no church reads nothing', async () => {
    await expect(listAuditLog(db, randomUUID())).rejects.toBeInstanceOf(NotAllowedError);
  });
});

type Logged = { at: string; action?: string; entity?: string; userId?: string; name?: string };

async function logged(church: Church, entries: Logged[]) {
  await asApp({ churchId: church.churchId }, async (client) => {
    for (const { at, action = 'fund.created', entity = 'Fund', userId = church.treasurerId, name = at } of entries) {
      await client.query(
        `INSERT INTO audit_logs (id, church_id, user_id, action, entity, entity_id, after, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [randomUUID(), church.churchId, userId, action, entity, randomUUID(), JSON.stringify({ name }), at],
      );
    }
  });
}

const numbered = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ at: '2026-03-10T15:00:00.000Z', name: `Fondo ${index + 1}` }));

const namesOf = (book: { rows: { what: string }[] }) => book.rows.map((row) => row.what);

describe('listAuditLog: by pages', () => {
  it('gives 30 at a time and how many there are, without repeating or skipping', async () => {
    await logged(a, numbered(65));

    const first = await listAuditLog(db, a.treasurerId);
    const second = await listAuditLog(db, a.treasurerId, { after: first.nextCursor! });
    const third = await listAuditLog(db, a.treasurerId, { after: second.nextCursor! });

    expect([first.rows.length, second.rows.length, third.rows.length]).toEqual([30, 30, 6]);
    expect([first.total, second.total, third.total]).toEqual([66, 66, 66]);
    expect(third.nextCursor).toBeNull();
    expect(new Set([first, second, third].flatMap((page) => page.rows.map((row) => row.id))).size).toBe(66);
    expect(namesOf(first).slice(0, 2)).toEqual(['Fondo 65', 'Fondo 64']);
  });

  it('goes on from the same place when something is logged between pages, and says the log changed', async () => {
    await logged(a, numbered(40));
    const first = await listAuditLog(db, a.treasurerId);

    await createMinistry(db, a.treasurerId, { name: 'Llegó después' });
    const second = await listAuditLog(db, a.treasurerId, { after: first.nextCursor! });

    expect(namesOf(second)[0]).toBe('Fondo 10');
    expect(second.rows).toHaveLength(11);
    expect(second.total).toBe(42);
    expect(second.revision).not.toBe(first.revision);
  });

  it('gives as many rows as asked from the top', async () => {
    await logged(a, numbered(65));

    expect((await listAuditLog(db, a.treasurerId, { size: 60 })).rows).toHaveLength(60);
  });
});

describe('listAuditLog: filtered over the whole history', () => {
  it('takes whole days of Bogotá, even the ones far below the first page', async () => {
    await logged(a, [
      { at: '2026-03-01T04:59:59.999Z', name: 'Antes' },
      { at: '2026-03-01T05:00:00.000Z', name: 'Primer instante' },
      { at: '2026-03-02T04:59:59.999Z', name: 'Último instante' },
      { at: '2026-03-02T05:00:00.000Z', name: 'Después' },
      ...numbered(35),
    ]);

    const march = await listAuditLog(db, a.treasurerId, { filters: { from: '2026-03-01', to: '2026-03-01' } });

    expect(namesOf(march)).toEqual(['Último instante', 'Primer instante']);
    expect(march.total).toBe(2);
    expect(march.nextCursor).toBeNull();
    expect((await listAuditLog(db, a.treasurerId, { filters: { from: '2026-03-02', to: '2026-03-01' } })).total).toBe(40);
  });

  it('keeps what one person did, and offers the people of the church by name', async () => {
    await logged(a, [{ at: '2026-03-10T15:00:00.000Z', userId: a.pastorId, name: 'Del pastor' }, ...numbered(3)]);

    const book = await listAuditLog(db, a.treasurerId, { filters: { userId: a.pastorId } });

    expect(namesOf(book)).toEqual(['Del pastor']);
    expect(book.total).toBe(1);
    expect(book.people).toEqual([
      { id: a.pastorId, name: 'Pastor Iglesia A' },
      { id: a.treasurerId, name: 'Tesorero Iglesia A' },
    ]);
    expect(book.filters).toEqual({ userId: a.pastorId });
  });

  it('keeps the groups asked for, and combines them with the other filters', async () => {
    await createFund(db, a.treasurerId, { name: 'Obras' });
    await createMinistry(db, a.treasurerId, { name: 'Intercesión' });
    await createMember(db, a.treasurerId, { name: 'Rincón Ortega', type: 'FAMILY' });

    const funds = await listAuditLog(db, a.treasurerId, { filters: { topics: ['funds'] } });
    const both = await listAuditLog(db, a.treasurerId, { filters: { topics: ['funds', 'members'], userId: a.treasurerId } });

    expect(namesOf(funds)).toEqual(['Obras']);
    expect(namesOf(both)).toEqual(['Rincón Ortega', 'Obras']);
    expect((await listAuditLog(db, a.treasurerId, { filters: { topics: ['funds'], userId: a.pastorId } })).total).toBe(0);
  });

  it('ignores a person who is not of the church', async () => {
    await createFund(db, a.treasurerId, { name: 'Solo de A' });
    await createFund(db, b.treasurerId, { name: 'Solo de B' });

    for (const userId of [a.treasurerId, a.pastorId]) {
      const book = await listAuditLog(db, userId, { filters: { userId: b.treasurerId, topics: ['funds'] } });
      expect(namesOf(book)).toEqual(['Solo de A']);
      expect(book.total).toBe(1);
      expect(book.filters).toEqual({ topics: ['funds'] });
      expect(book.people.map((person) => person.id).sort()).toEqual([a.pastorId, a.treasurerId].sort());
    }
  });
});

describe('getAuditEntry', () => {
  it('returns one entry of the church of the user, and nothing for one of another church', async () => {
    await createFund(db, a.treasurerId, { name: 'Solo de A' });
    const [mine] = await rows(a.treasurerId);

    expect(await getAuditEntry(db, a.pastorId, mine.id)).toMatchObject({ id: mine.id, what: 'Solo de A' });
    expect(await getAuditEntry(db, b.treasurerId, mine.id)).toBeNull();
    expect(await getAuditEntry(db, a.treasurerId, 'no-es-un-id')).toBeNull();
  });
});

describe('the onboarding in the log (issue 275)', () => {
  it('shows the name the treasurer has today, without their email or their id', async () => {
    await changeName(db, a.treasurerId, 'Lucía Vargas Ríos');

    const onboarding = (await listAuditLog(db, a.treasurerId)).rows.find((row) => row.action === 'church.created')!;

    expect(onboarding.who).toEqual({ name: 'Lucía Vargas Ríos', role: 'TREASURER' });
    expect(onboarding.changes.map((change) => change.field)).toEqual(['Nombre', 'Fondos', 'Cuentas', 'Rubros', 'Ministerios']);
    expect(JSON.stringify(onboarding)).not.toContain('@');
    expect(JSON.stringify(onboarding.changes)).not.toContain(a.treasurerId);
  });

  it('reads a record of the old shape, with the email, the same as a new one', async () => {
    const oldId = randomUUID();
    await asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO audit_logs (id, church_id, user_id, action, entity, entity_id, after)
         SELECT $1, church_id, user_id, action, entity, entity_id,
                (after - 'treasurerId') || jsonb_build_object('treasurer', 'antes@ejemplo.test')
         FROM audit_logs WHERE action = 'church.created'`,
        [oldId],
      ),
    );

    const [older, newer] = (await listAuditLog(db, a.treasurerId)).rows.filter((row) => row.action === 'church.created');

    expect(older.id).toBe(oldId);
    expect({ ...older, id: newer.id, seq: newer.seq, at: newer.at }).toEqual(newer);
  });
});
