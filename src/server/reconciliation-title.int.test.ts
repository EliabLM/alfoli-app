import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  getFundLedger,
  getFundsOverview,
  getHome,
  getLedger,
  getMinutes,
  getReconciliations,
  listAuditLog,
  listClosedReconciliations,
  listFunds,
  openReconciliation,
  recordIncome,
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
});
