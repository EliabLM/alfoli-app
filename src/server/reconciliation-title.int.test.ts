import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { meanwhile } from '@/test/concurrent';
import { createDb } from './db';
import {
  closeReconciliation,
  deleteReconciliation,
  getFundLedger,
  getFundsOverview,
  getHome,
  getLedger,
  getMinutes,
  getReconciliations,
  listAuditLog,
  listClosedReconciliations,
  listFunds,
  openOpeningBalances,
  openReconciliation,
  recordIncome,
  renameReconciliation,
  reverseEntry,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

async function meeting(church: Church, instant: string, title?: string): Promise<string> {
  const { id } = await openReconciliation(db, church.treasurerId, new Date(instant));
  if (title) await asApp({ churchId: church.churchId }, (client) => client.query('UPDATE reconciliations SET title = $2 WHERE id = $1', [id, title]));
  return id;
}

const close = (church: Church, reconciliationId: string) =>
  closeReconciliation(db, church.treasurerId, { reconciliationId, attendeeIds: [church.treasurerId] });

describe('the saved title of a reconciliation (issue 331)', () => {
  it.each([
    ['2026-12-16T20:00:00Z', 'Quincena del 15-dic-2026'],
    ['2026-12-28T20:00:00Z', 'Quincena del 15-dic-2026'],
    ['2026-12-15T20:00:00Z', 'Quincena del 30-nov-2026'],
    ['2027-01-04T20:00:00Z', 'Quincena del 31-dic-2026'],
  ])('a meeting of %s saves «%s»', async (instant, title) => {
    const id = await meeting(a, instant);

    const saved = await asApp({ churchId: a.churchId }, async (client) => (await client.query('SELECT id, title FROM reconciliations')).rows);
    expect(saved).toEqual([{ id, title }]);
  });

  it('is what the reconciliation shows while open, in the list and in its minutes, and not its fortnight', async () => {
    const id = await meeting(a, '2026-12-16T20:00:00Z', 'Reunión inventada');
    await meeting(b, '2026-12-16T20:00:00Z', 'Reunión de la otra iglesia');

    expect((await getReconciliations(db, a.pastorId)).open).toMatchObject({ title: 'Reunión inventada', fortnight: '2026-12-15' });
    await close(a, id);

    expect((await listClosedReconciliations(db, a.pastorId)).rows.map((row) => row.title)).toEqual(['Reunión inventada']);
    expect(await getMinutes(db, a.pastorId, id)).toMatchObject({ title: 'Reunión inventada' });
    expect((await getReconciliations(db, b.pastorId)).open).toMatchObject({ title: 'Reunión de la otra iglesia' });
  });

  it('is what the Inicio, the Libro, the ledger of a fund and the Bitácora say', async () => {
    const funds = await listFunds(db, a.treasurerId);
    const fundOf = (kind: string) => funds.find((fund) => fund.kind === kind)!.id;
    await recordIncome(db, a.treasurerId, {
      date: '2026-12-13',
      concept: '',
      amount: '1.000.000',
      fundId: fundOf('GENERAL'),
      incomeClass: 'TITHE',
      accountId: a.cashId,
      anonymous: true,
    });
    await close(a, await meeting(a, '2026-12-16T20:00:00Z', 'Reunión inventada'));
    await meeting(a, '2027-01-04T20:00:00Z', 'Otra reunión');

    const home = await getHome(db, a.pastorId, new Date('2027-01-04T21:00:00Z'));
    expect(home.lastMeeting!.title).toBe('Reunión inventada');
    expect(home.trend!.bars.map((bar) => bar.title)).toEqual(['Reunión inventada']);
    expect(home.nextMeeting).toMatchObject({ title: 'Otra reunión', open: { label: 'Conciliación en curso: Otra reunión' } });

    expect((await getLedger(db, a.pastorId)).titheTotals.previous.closed).toEqual({ title: 'Reunión inventada', opening: false });

    const book = (await getFundLedger(db, a.pastorId, fundOf('TITHE_OF_TITHES')))!;
    expect(book.rows.map((row) => row.concept)).toEqual(['Diezmo de diezmos · Reunión inventada']);
    expect((await getFundsOverview(db, a.pastorId)).funds.map((fund) => fund.last)).toEqual(['Entró $100.000 · Reunión inventada']);

    const told = (await listAuditLog(db, a.pastorId)).rows.filter((row) => /^reconciliation\.(opened|closed)$/.test(row.action));
    expect(told.map((row) => [row.action, row.what])).toEqual([
      ['reconciliation.opened', 'Otra reunión'],
      ['reconciliation.closed', 'Reunión inventada'],
      ['reconciliation.opened', 'Reunión inventada'],
    ]);
  });

  it('is what the minutes call the ones around them and the ones a reversal joins', async () => {
    const general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const offering = await recordIncome(db, a.treasurerId, {
      date: '2026-11-28',
      concept: 'Ofrenda',
      amount: '50.000',
      fundId: general,
      incomeClass: 'OFFERING',
      accountId: a.cashId,
    });
    const first = await meeting(a, '2026-12-06T20:00:00Z', 'Reunión inventada');
    await close(a, first);
    await reverseEntry(db, a.treasurerId, offering.id, { reason: 'Se registró dos veces' });
    const second = await meeting(a, '2026-12-20T20:00:00Z', 'Otra reunión');
    await close(a, second);

    const before = (await getMinutes(db, a.pastorId, first))!;
    const after = (await getMinutes(db, a.pastorId, second))!;

    expect(before.neighbours).toEqual({ previous: null, next: { id: second, title: 'Otra reunión' } });
    expect(after.neighbours).toEqual({ previous: { id: first, title: 'Reunión inventada' }, next: null });
    expect(before.movements[0].laterReversal).toMatchObject({ takenBy: { id: second, title: 'Otra reunión' } });
    expect(after.movements[0].reverses).toEqual({ title: 'Reunión inventada' });
    expect(await getMinutes(db, b.pastorId, first)).toBeNull();
  });
});

describe('opening with a title written by the treasurer (issue 332)', () => {
  const now = new Date('2026-12-16T20:00:00Z');
  const openWith = (title: string, userId = a.treasurerId) => openReconciliation(db, userId, now, { title });

  it.each([
    ['Reunión de fin de año', 'Reunión de fin de año'],
    ['  Junta inventada  ', 'Junta inventada'],
    ['   ', 'Quincena del 15-dic-2026'],
    ['x'.repeat(80), 'x'.repeat(80)],
  ])('«%s» is saved as «%s», with its audit record', async (typed, saved) => {
    const opened = await openWith(typed);

    expect((await getReconciliations(db, a.pastorId)).open).toMatchObject({ id: opened.id, title: saved, fortnight: '2026-12-15' });
    expect(await auditLog(a.churchId)).toEqual([
      expect.objectContaining({ action: 'reconciliation.opened', entityId: opened.id, after: expect.objectContaining({ title: saved }) }),
    ]);
  });

  it('a title over 80 characters opens nothing', async () => {
    await expect(openWith('x'.repeat(81))).rejects.toMatchObject({ errors: ['El título debe tener como máximo 80 caracteres.'] });

    expect((await getReconciliations(db, a.treasurerId)).open).toBeNull();
    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('a pastor cannot open one, with a title or without', async () => {
    await expect(openWith('Del pastor', a.pastorId)).rejects.toMatchObject({ errors: [expect.any(String)] });

    expect((await getReconciliations(db, a.treasurerId)).open).toBeNull();
  });

  it('stays in its church', async () => {
    await openWith('Solo de la A');

    expect((await getReconciliations(db, b.pastorId)).open).toBeNull();
    expect(await auditLog(b.churchId)).toEqual([]);
  });

  it('the skipped fortnights are still counted from the fortnight', async () => {
    const first = await openReconciliation(db, a.treasurerId, new Date('2026-11-18T20:00:00Z'), { title: 'Nombre sin fecha' });
    await close(a, first.id);
    await openWith('Quincena del 31-dic-2030');

    expect((await getReconciliations(db, a.treasurerId, now)).skipped).toEqual(['2026-11-30']);
  });
});

describe('changing the title of the open reconciliation (issue 332)', () => {
  const now = new Date('2026-12-16T20:00:00Z');
  let id: string;

  beforeEach(async () => {
    id = (await openReconciliation(db, a.treasurerId, now)).id;
  });

  const rename = (title: string, userId = a.treasurerId, on = db) => renameReconciliation(on, userId, { reconciliationId: id, title });
  const titleNow = async () => (await getReconciliations(db, a.pastorId)).open?.title;
  const changes = async () => (await auditLog(a.churchId)).filter((row) => row.action === 'reconciliation.titleChanged');

  it('saves it with its audit record, and the Inicio and the list say it', async () => {
    await rename('  Reunión inventada ');

    expect(await titleNow()).toBe('Reunión inventada');
    expect(await changes()).toEqual([
      {
        userId: a.treasurerId,
        action: 'reconciliation.titleChanged',
        entity: 'Reconciliation',
        entityId: id,
        before: { title: 'Quincena del 15-dic-2026' },
        after: { title: 'Reunión inventada' },
      },
    ]);
    expect((await getHome(db, a.pastorId, now)).nextMeeting).toMatchObject({ title: 'Reunión inventada' });
    await close(a, id);
    expect((await listClosedReconciliations(db, a.pastorId)).rows.map((row) => row.title)).toEqual(['Reunión inventada']);
  });

  it('left blank goes back to the proposal of its fortnight', async () => {
    await rename('Reunión inventada');
    await rename('   ');

    expect(await titleNow()).toBe('Quincena del 15-dic-2026');
    expect(await changes()).toHaveLength(2);
  });

  it('saved as it was writes nothing', async () => {
    await rename('Quincena del 15-dic-2026');

    expect(await changes()).toEqual([]);
  });

  it('over 80 characters changes nothing', async () => {
    await expect(rename('x'.repeat(81))).rejects.toMatchObject({ errors: ['El título debe tener como máximo 80 caracteres.'] });

    expect(await titleNow()).toBe('Quincena del 15-dic-2026');
    expect(await changes()).toEqual([]);
  });

  it('is refused once closed', async () => {
    await close(a, id);

    await expect(rename('Tarde')).rejects.toMatchObject({ errors: ['La conciliación ya está cerrada: no se reabre.'] });

    expect((await getMinutes(db, a.pastorId, id))!.title).toBe('Quincena del 15-dic-2026');
    expect(await changes()).toEqual([]);
  });

  it('is refused to a pastor', async () => {
    await expect(rename('Del pastor', a.pastorId)).rejects.toMatchObject({ errors: [expect.any(String)] });

    expect(await titleNow()).toBe('Quincena del 15-dic-2026');
    expect(await changes()).toEqual([]);
  });

  it('is refused to the treasurer of another church', async () => {
    await expect(rename('De la otra', b.treasurerId)).rejects.toMatchObject({ errors: ['No hay una conciliación abierta.'] });

    expect(await titleNow()).toBe('Quincena del 15-dic-2026');
    expect(await changes()).toEqual([]);
    expect(await auditLog(b.churchId)).toEqual([]);
  });

  it('is refused when the reconciliation closes while it was being sent', async () => {
    const result = await meanwhile(db, 'auditLog.create', (on) => closeReconciliation(on, a.treasurerId, { reconciliationId: id, attendeeIds: [a.treasurerId] }), () => rename('Tarde'));

    expect(result).toEqual({
      first: { ok: true, value: undefined },
      second: { ok: false, errors: ['La conciliación ya está cerrada: no se reabre.'] },
      secondWaited: true,
    });
    expect((await getMinutes(db, a.pastorId, id))!.title).toBe('Quincena del 15-dic-2026');
    expect(await changes()).toEqual([]);
  });

  it('is in the minutes when it is saved just before the close', async () => {
    const result = await meanwhile(db, 'auditLog.create', (on) => rename('A tiempo', a.treasurerId, on), () => close(a, id));

    expect(result).toMatchObject({ first: { ok: true }, second: { ok: true }, secondWaited: true });
    expect((await getMinutes(db, a.pastorId, id))!.title).toBe('A tiempo');
  });
});

describe('the name of the opening balances (issue 332)', () => {
  it('does not change', async () => {
    const { id } = await openOpeningBalances(db, a.treasurerId, new Date('2026-12-16T20:00:00Z'));

    await expect(renameReconciliation(db, a.treasurerId, { reconciliationId: id, title: 'Otro' })).rejects.toMatchObject({
      errors: ['La conciliación de saldos iniciales no cambia de nombre.'],
    });

    expect((await getReconciliations(db, a.pastorId)).open?.title).toBe('Saldos iniciales');
  });
});

describe('the audit log of a reconciliation that was renamed and then deleted (issue 332)', () => {
  it('calls it by the last title it had, also in the records from before', async () => {
    const { id } = await openReconciliation(db, a.treasurerId, new Date('2026-12-16T20:00:00Z'), { title: 'Primer nombre' });
    await renameReconciliation(db, a.treasurerId, { reconciliationId: id, title: 'Último nombre inventado' });
    await deleteReconciliation(db, a.treasurerId, { reconciliationId: id });

    const told = (await listAuditLog(db, a.pastorId)).rows.filter((row) => row.entity === 'Reconciliation');
    expect(told.map((row) => [row.action, row.what])).toEqual([
      ['reconciliation.deleted', 'Último nombre inventado'],
      ['reconciliation.titleChanged', 'Último nombre inventado'],
      ['reconciliation.opened', 'Último nombre inventado'],
    ]);
  });
});
