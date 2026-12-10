import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { changeName } from './profile';
import {
  adjustTitheTransfer,
  closeReconciliation,
  createMember,
  getMinutes,
  getReconciliations,
  listAuditLog,
  listFunds,
  noteRealMoney,
  openReconciliation,
  recordIncome,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
/** The first meeting of A, quincena del 15 de noviembre, and the second, del 30. */
let first: string;
let second: string;

const fund = async (church: Church, kind: 'TITHES' | 'OFFERINGS') =>
  (await listFunds(db, church.treasurerId)).find((candidate) => candidate.kind === kind)!.id;

const offering = async (church: Church, date: string, amount: string, concept: string) =>
  recordIncome(db, church.treasurerId, { date, concept, amount, fundId: await fund(church, 'OFFERINGS'), accountId: church.cashId });

const close = (church: Church, reconciliationId: string) =>
  closeReconciliation(db, church.treasurerId, { reconciliationId, attendeeIds: [church.treasurerId, church.pastorId] });

async function meeting(church: Church, instant: string) {
  const { id } = await openReconciliation(db, church.treasurerId, new Date(instant));
  return id;
}

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');

  await offering(a, '2026-11-20', '100.000', 'Ofrenda del primer mes');
  first = await meeting(a, '2026-11-22T20:00:00Z');
  await close(a, first);

  const member = await createMember(db, a.treasurerId, { name: 'Familia Inventada', type: 'FAMILY' });
  await recordIncome(db, a.treasurerId, {
    date: '2026-11-29',
    concept: '',
    amount: '200.000',
    fundId: await fund(a, 'TITHES'),
    accountId: a.nequiId,
    memberId: member.id,
  });
  await offering(a, '2026-11-02', '30.000', 'Ofrenda que se había olvidado');
  second = await meeting(a, '2026-12-06T20:00:00Z');
  await noteRealMoney(db, a.treasurerId, { reconciliationId: second, accountId: a.cashId, amount: '125.000', note: 'Falta un recibo' });
  await adjustTitheTransfer(db, a.treasurerId, { reconciliationId: second, amount: '15.000' });
  await close(a, second);

  // The other church has money and a meeting of its own.
  await offering(b, '2026-11-03', '999.000', 'Ofrenda de la otra iglesia');
  await close(b, await meeting(b, '2026-12-06T20:00:00Z'));
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

describe('getMinutes', () => {
  it('gives the whole minutes of a closed reconciliation, to the treasurer and to the pastor alike', async () => {
    const minutes = await getMinutes(db, a.treasurerId, second);

    expect(minutes).toMatchObject({ id: second, fortnight: '2026-11-30', meetingDate: '2026-12-06' });
    expect(minutes!.attendees.map((person) => person.name)).toEqual(['Pastor Iglesia A', 'Tesorero Iglesia A']);
    expect(minutes!.differences).toMatchObject([
      { name: 'Efectivo', expected: 13_000_000n, real: 12_500_000n, difference: -500_000n, note: 'Falta un recibo' },
      { name: 'Nequi del tesorero', expected: 20_000_000n, real: null },
    ]);
    expect(minutes!.totals.byAccount.map((line) => line)).toMatchObject([
      { name: 'Efectivo', balance: 13_000_000n },
      { name: 'Nequi del tesorero', balance: 20_000_000n },
    ]);
    expect(minutes!.tithe).toEqual({ tithes: 20_000_000n, proposal: 2_000_000n, transferred: 1_500_000n });
    expect(minutes!.totals.total).toEqual({ income: 23_000_000n, expense: 0n, balance: 33_000_000n });
    expect(minutes!.totals.byFund.map((line) => [line.name, line.balance])).toEqual([
      ['Diezmo de diezmos', 1_500_000n],
      ['Diezmos', 18_500_000n],
      ['Ofrendas', 13_000_000n],
    ]);
    expect(await getMinutes(db, a.pastorId, second)).toEqual(minutes);
  });

  it('lists what it took by date, with its detail, and marks what is dated in an earlier fortnight', async () => {
    const { movements } = (await getMinutes(db, a.pastorId, second))!;

    expect(movements.map((row) => [row.date, row.concept, row.earlier])).toEqual([
      ['2026-11-02', 'Ofrenda que se había olvidado', true],
      ['2026-11-29', 'Diezmo', false],
      ['2026-12-06', 'Traslado al Diezmo de diezmos', false],
    ]);
    expect(movements[1]).toMatchObject({ memberName: 'Familia Inventada', fundName: 'Diezmos' });
  });

  it('keeps the first one as it was, whatever came after', async () => {
    const minutes = await getMinutes(db, a.treasurerId, first);

    expect(minutes!.totals.total).toEqual({ income: 10_000_000n, expense: 0n, balance: 10_000_000n });
    expect(minutes!.movements.map((row) => row.concept)).toEqual(['Ofrenda del primer mes']);
  });

  it('is not seen by another church, neither by its treasurer nor by its pastor (RLS)', async () => {
    expect(await getMinutes(db, b.treasurerId, second)).toBeNull();
    expect(await getMinutes(db, b.pastorId, second)).toBeNull();
  });

  it('there are no minutes of an open reconciliation, nor of one that does not exist', async () => {
    const open = await meeting(a, '2026-12-20T20:00:00Z');

    expect(await getMinutes(db, a.treasurerId, open)).toBeNull();
    expect(await getMinutes(db, a.treasurerId, randomUUID())).toBeNull();
    expect(await getMinutes(db, a.treasurerId, 'no-es-un-id')).toBeNull();
  });
});

describe('the name of each attendee in the minutes (spec #79, stories 20 and 23)', () => {
  /** Someone changes their name after the meeting, from Perfil. */
  const rename = (userId: string, name: string) => changeName(db, userId, name);
  const attendeeNames = async (userId: string, reconciliationId: string) =>
    (await getMinutes(db, userId, reconciliationId))!.attendees.map((person) => person.name);

  it('keeps the name each one had at the meeting, though they change it later', async () => {
    await rename(a.treasurerId, 'Tesorero Con Otro Nombre');

    expect(await attendeeNames(a.pastorId, second)).toEqual(['Pastor Iglesia A', 'Tesorero Iglesia A']);
    const { closed } = await getReconciliations(db, a.treasurerId);
    expect(closed.map((reconciliation) => reconciliation.attendees.map((person) => [person.name, person.role]))).toEqual([
      [
        ['Pastor Iglesia A', 'PASTOR'],
        ['Tesorero Iglesia A', 'TREASURER'],
      ],
      [
        ['Pastor Iglesia A', 'PASTOR'],
        ['Tesorero Iglesia A', 'TREASURER'],
      ],
    ]);
  });

  it('saves the copy with the attendee, in the church of the reconciliation', async () => {
    const saved = await asApp({ churchId: a.churchId }, async (client) =>
      (await client.query('SELECT user_id AS "userId", name FROM reconciliation_attendees WHERE reconciliation_id = $1 ORDER BY name', [second]))
        .rows,
    );

    expect(saved).toEqual([
      { userId: a.pastorId, name: 'Pastor Iglesia A' },
      { userId: a.treasurerId, name: 'Tesorero Iglesia A' },
    ]);
  });

  it('takes the name the attendee has when the reconciliation closes', async () => {
    await rename(a.pastorId, 'Pastora Renombrada');
    const third = await meeting(a, '2026-12-20T20:00:00Z');
    await close(a, third);

    expect(await attendeeNames(a.treasurerId, third)).toEqual(['Pastora Renombrada', 'Tesorero Iglesia A']);
    expect(await attendeeNames(a.treasurerId, second)).toEqual(['Pastor Iglesia A', 'Tesorero Iglesia A']);
  });

  it('the rest of the audit log shows the name each one has now', async () => {
    await rename(a.treasurerId, 'Tesorero Con Otro Nombre');

    const { rows } = await listAuditLog(db, a.pastorId);
    const closing = rows.find((row) => row.action === 'reconciliation.closed');
    expect(closing!.who.name).toBe('Tesorero Con Otro Nombre');
    expect(new Set(rows.map((row) => row.who.name))).toEqual(new Set(['Tesorero Con Otro Nombre']));
  });
});

describe('the skipped fortnight of the church (story 43)', () => {
  const skipped = async (userId: string, instant: string) =>
    (await getReconciliations(db, userId, new Date(instant))).skipped;

  it('tells which fortnight was left without a reconciliation', async () => {
    expect(await skipped(a.treasurerId, '2026-12-20T20:00:00Z')).toEqual([]);
    expect(await skipped(a.treasurerId, '2027-01-05T20:00:00Z')).toEqual(['2026-12-15']);
  });

  it('counts only the reconciliations of the church', async () => {
    const other = await makeChurch(db, 'Iglesia C');

    expect(await skipped(other.treasurerId, '2027-01-05T20:00:00Z')).toEqual([]);
  });

  it('counts from the meeting that is open', async () => {
    await meeting(a, '2027-01-05T20:00:00Z');

    // Looked at weeks later, the open one is still the quincena del 31 de diciembre.
    expect(await skipped(a.treasurerId, '2027-02-20T20:00:00Z')).toEqual(['2026-12-15']);
  });
});
