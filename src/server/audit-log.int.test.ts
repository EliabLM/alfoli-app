import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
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

/** The log of a church without its onboarding entry, newest first. */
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

  it('pages: a cursor continues where the page ended, without repeating or skipping', async () => {
    // One entry each: a fund would write two, its own and its line item's.
    for (const name of ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco']) await createMinistry(db, a.treasurerId, { name });

    const first = await listAuditLog(db, a.treasurerId, { limit: 2 });
    const second = await listAuditLog(db, a.treasurerId, { limit: 2, before: first.nextCursor! });
    const third = await listAuditLog(db, a.treasurerId, { limit: 2, before: second.nextCursor! });

    expect(first.rows).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    expect(third.nextCursor).toBeNull();
    const all = [...first.rows, ...second.rows, ...third.rows];
    expect(new Set(all.map((row) => row.id)).size).toBe(all.length);
    expect(all).toHaveLength(6); // the onboarding entry and the five ministries
    expect(all.at(-1)).toMatchObject({ action: 'church.created' });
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
        const seen = (await listAuditLog(db, userId, { limit: 100 })).rows;
        expect(seen.map((row) => row.what)).toContain(own);
        expect(seen.map((row) => row.what)).not.toContain(other);
      }
    }
  });

  it('a user with no church reads nothing', async () => {
    await expect(listAuditLog(db, randomUUID())).rejects.toBeInstanceOf(NotAllowedError);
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
