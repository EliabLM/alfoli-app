import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { changeName } from './profile';
import {
  closeReconciliation,
  createMember,
  getMinutes,
  getReconciliations,
  listAuditLog,
  listFunds,
  listMinistries,
  noteRealMoney,
  openReconciliation,
  recordAccountTransfer,
  recordExpense,
  recordIncome,
  reverseEntry,
  listLineItems,
  saveDistribution,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
/** The first meeting of A, quincena del 15 de noviembre, and the second, del 30. */
let first: string;
let second: string;

const general = async (church: Church) =>
  (await listFunds(db, church.treasurerId)).find((candidate) => candidate.kind === 'GENERAL')!.id;

const offering = async (church: Church, date: string, amount: string, concept: string) =>
  recordIncome(db, church.treasurerId, { date, concept, amount, fundId: await general(church), incomeClass: 'OFFERING', accountId: church.cashId });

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
    fundId: await general(a),
    incomeClass: 'TITHE',
    accountId: a.nequiId,
    memberId: member.id,
  });
  await offering(a, '2026-11-02', '30.000', 'Ofrenda que se había olvidado');
  second = await meeting(a, '2026-12-06T20:00:00Z');
  await noteRealMoney(db, a.treasurerId, { reconciliationId: second, accountId: a.cashId, amount: '125.000', note: 'Falta un recibo' });
  const titheItem = (await listLineItems(db, a.treasurerId)).find((item) => item.kind === 'TITHE_OF_TITHES')!;
  await saveDistribution(db, a.treasurerId, {
    reconciliationId: second,
    lines: [{ id: randomUUID(), lineItemId: titheItem.id, concept: '', ministryId: null, parts: [{ accountId: a.nequiId, amount: '15.000' }] }],
  });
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
      // What the meeting saw: the money of the fund General before its distribution (issue 173).
      { name: 'Nequi del tesorero', expected: 20_000_000n, real: null },
    ]);
    expect(minutes!.totals.byAccount.map((line) => line)).toMatchObject([
      { name: 'Efectivo', balance: 13_000_000n },
      // What it left: the 15.000 of the distribution are set apart, out of the accounts of the General.
      { name: 'Nequi del tesorero', balance: 18_500_000n },
    ]);
    expect(minutes!.tithe).toEqual({ tithes: 20_000_000n, transferred: 1_500_000n });
    expect(minutes!.totals.total).toEqual({ income: 23_000_000n, expense: 0n, balance: 33_000_000n });
    expect(minutes!.totals.byFund.map((line) => [line.name, line.balance])).toEqual([
      ['Diezmo de diezmos', 1_500_000n],
      ['General', 31_500_000n],
    ]);
    expect(await getMinutes(db, a.pastorId, second)).toEqual(minutes);
  });

  it('lists what it took by date, with its detail, and marks what is dated in an earlier fortnight', async () => {
    const { movements } = (await getMinutes(db, a.pastorId, second))!;

    expect(movements.map((row) => [row.date, row.concept, row.earlier])).toEqual([
      ['2026-11-02', 'Ofrenda que se había olvidado', true],
      ['2026-11-29', 'Diezmo', false],
      ['2026-12-06', 'Diezmo de diezmos', false],
    ]);
    expect(movements[1]).toMatchObject({ memberName: 'Familia Inventada', fundName: 'General' });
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

describe('the minutes by blocks, with the summary of the fortnight on top (spec #175, ticket #176)', () => {
  const kinds = (sheet: { blocks: { kind: string }[] }) => sheet.blocks.map((block) => block.kind);

  it('reads the second meeting as its sheet: the first one is its previous balance', async () => {
    const minutes = (await getMinutes(db, a.pastorId, second))!;
    const { summary, blocks } = minutes.sheet;

    expect(summary).toEqual({
      tithes: 20_000_000n,
      offerings: 3_000_000n,
      fortnight: 23_000_000n,
      previous: 10_000_000n,
      total: 33_000_000n,
      distributed: 1_500_000n,
      left: 31_500_000n,
    });
    expect(blocks.map((block) => [block.kind, block.subtotal, block.rows.map((row) => row.concept)])).toEqual([
      ['TITHES', 20_000_000n, ['Diezmo']],
      ['OFFERINGS', 3_000_000n, ['Ofrenda que se había olvidado']],
      ['DISTRIBUTION', 1_500_000n, ['Diezmo de diezmos']],
    ]);
    expect(blocks[0].rows[0]).toMatchObject({ memberName: 'Familia Inventada', accountName: 'Nequi del tesorero' });
    expect(blocks[0].byAccount).toEqual([{ accountId: a.nequiId, name: 'Nequi del tesorero', amount: 20_000_000n }]);
    // The mark of an earlier date stays on its row.
    expect(blocks[1].rows[0].earlier).toBe(true);
    // The same figures as before: the tithes of the 10 % and the income of the totals.
    expect(summary.tithes).toBe(minutes.tithe.tithes);
    expect(summary.fortnight).toBe(minutes.totals.total.income);
  });

  it('ends with the control: each account as it was at the closing (ticket #177)', async () => {
    const minutes = (await getMinutes(db, a.pastorId, second))!;

    expect(minutes.sheet.control).toEqual({ accounts: minutes.differences, countedCash: minutes.countedCash });
    // The book of each account is the balance of the totals before the distribution, which leaves the Nequi (issue 173).
    const distributed = (id: string) => (id === a.nequiId ? (minutes.titheTransfer ?? 0n) : 0n);
    expect(minutes.sheet.control!.accounts.map((line) => [line.accountId, line.expected])).toEqual(
      minutes.totals.byAccount.map((line) => [line.id, line.balance + distributed(line.id)]),
    );
  });

  it('gives each entry of a meeting with a distribution its block, and the figures of the totals do not change', async () => {
    const ministryId = (await listMinistries(db, a.treasurerId))[0].id;
    const tithes = await general(a);
    const offerings = tithes;
    const zea = await createMember(db, a.treasurerId, { name: 'Zea Inventada', type: 'FAMILY' });
    const alvarez = await createMember(db, a.treasurerId, { name: 'Álvarez Inventado', type: 'FAMILY' });
    const tithe = (memberId: string, amount: string, accountId: string) =>
      recordIncome(db, a.treasurerId, { date: '2026-12-12', concept: '', amount, fundId: tithes, incomeClass: 'TITHE', accountId, memberId });
    await tithe(zea.id, '60.000', a.nequiId);
    await recordIncome(db, a.treasurerId, { date: '2026-12-12', concept: '', amount: '50.000', fundId: tithes, incomeClass: 'TITHE', accountId: a.cashId, anonymous: true });
    await tithe(alvarez.id, '40.000', a.cashId);
    await recordExpense(db, a.treasurerId, {
      date: '2026-12-13',
      concept: 'Compra de bombillos',
      amount: '20.000',
      fundId: offerings,
      accountId: a.cashId,
      memberId: '',
      ministryId,
      lineItemId: '',
      relatedParty: false,
    });
    await recordAccountTransfer(db, a.treasurerId, {
      date: '2026-12-14',
      concept: 'Consignación del efectivo',
      amount: '10.000',
      fundId: offerings,
      fromAccountId: a.cashId,
      toAccountId: a.nequiId,
    });
    const [firstOffering] = (await getMinutes(db, a.treasurerId, first))!.movements;
    await reverseEntry(db, a.treasurerId, firstOffering.id, { reason: 'Se registró dos veces' }, new Date('2026-12-15T15:00:00Z'));
    const third = await meeting(a, '2026-12-20T20:00:00Z');
    await close(a, third);

    const minutes = (await getMinutes(db, a.treasurerId, third))!;
    const { summary, blocks } = minutes.sheet;

    expect(summary).toEqual({
      tithes: 15_000_000n,
      offerings: -10_000_000n,
      fortnight: 5_000_000n,
      // What the second meeting left.
      previous: 31_500_000n,
      total: 36_500_000n,
      distributed: 1_500_000n,
      left: 35_000_000n,
    });
    expect(kinds(minutes.sheet)).toEqual(['TITHES', 'DISTRIBUTION', 'OTHER_EXPENSES', 'TRANSFERS', 'REVERSALS']);
    const [titheBlock, , expenses, transfers, reversals] = blocks;
    expect(titheBlock.rows.map((row) => (row.anonymous ? 'Anónimo' : row.memberName))).toEqual([
      'Álvarez Inventado',
      'Zea Inventada',
      'Anónimo',
    ]);
    expect(titheBlock.byAccount.map((line) => [line.name, line.amount])).toEqual([
      ['Efectivo', 9_000_000n],
      ['Nequi del tesorero', 6_000_000n],
    ]);
    expect(expenses).toMatchObject({ subtotal: -2_000_000n, rows: [{ concept: 'Compra de bombillos', ministryName: expect.any(String) }] });
    expect(transfers).toMatchObject({ subtotal: 1_000_000n, rows: [{ accountName: 'Efectivo', transfer: { toAccountName: 'Nequi del tesorero' } }] });
    // The reversal says which meeting took what it undoes.
    expect(reversals).toMatchObject({
      subtotal: -10_000_000n,
      rows: [{ reversal: { reason: 'Se registró dos veces' }, reverses: { fortnight: '2026-11-15', opening: false } }],
    });

    // Every entry it took, once; and they add up what the totals by fund did.
    const rows = blocks.flatMap((block) => block.rows);
    expect(rows).toHaveLength(minutes.entryCount);
    expect(rows.reduce((sum, row) => sum + row.net, 0n)).toBe(minutes.totals.total.income - minutes.totals.total.expense);
    expect(summary.tithes).toBe(minutes.tithe.tithes);
  });
});

describe('the minutes before and after one (spec #175, ticket #179)', () => {
  const neighbours = async (userId: string, reconciliationId: string) => {
    const { previous, next } = (await getMinutes(db, userId, reconciliationId))!.neighbours;
    return [previous?.id ?? null, next?.id ?? null];
  };

  it('links each closed one to the ones around it, for the treasurer and the pastor alike', async () => {
    expect(await neighbours(a.treasurerId, first)).toEqual([null, second]);
    expect(await neighbours(a.pastorId, second)).toEqual([first, null]);
    // With what the screen needs to name them.
    expect((await getMinutes(db, a.treasurerId, second))!.neighbours.previous).toEqual({
      id: first,
      fortnight: '2026-11-15',
      opening: false,
    });
  });

  it('never goes to the open one, only once it closes', async () => {
    const third = await meeting(a, '2026-12-20T20:00:00Z');
    expect(await neighbours(a.treasurerId, second)).toEqual([first, null]);

    await close(a, third);

    expect(await neighbours(a.treasurerId, second)).toEqual([first, third]);
    expect(await neighbours(a.treasurerId, third)).toEqual([second, null]);
  });

  it('goes by the day of the meeting, not by when it was closed', async () => {
    // Held before the first one, and closed after the second.
    const older = await meeting(a, '2026-11-08T20:00:00Z');
    await close(a, older);

    expect(await neighbours(a.treasurerId, first)).toEqual([older, second]);
    expect(await neighbours(a.treasurerId, older)).toEqual([null, first]);
    expect(await neighbours(a.treasurerId, second)).toEqual([first, null]);
  });

  it('stays in the church: the meetings of another one are not in the way (RLS)', async () => {
    const [own] = (await getReconciliations(db, b.treasurerId)).closed;
    expect(await neighbours(b.treasurerId, own.id)).toEqual([null, null]);
    expect(await neighbours(b.pastorId, own.id)).toEqual([null, null]);

    // A later meeting of the other church is not the next one of this one.
    await close(b, await meeting(b, '2026-12-20T20:00:00Z'));

    expect(await neighbours(a.treasurerId, second)).toEqual([first, null]);
  });
});

describe('an entry reversed after its meeting (spec #175, ticket #178)', () => {
  const titheOf = async (userId: string) =>
    (await getMinutes(db, userId, second))!.movements.find((row) => row.memberName === 'Familia Inventada')!;
  const reverseTithe = async () =>
    reverseEntry(db, a.treasurerId, (await titheOf(a.treasurerId)).id, { reason: 'Se registró dos veces' }, new Date('2026-12-12T15:00:00Z'));
  /** Everything the minutes add up, which a later reversal must leave as it was. */
  const figures = async () => {
    const { sheet, totals, tithe, differences, entryCount } = (await getMinutes(db, a.treasurerId, second))!;
    const blocks = sheet.blocks.map(({ kind, subtotal, byAccount, rows }) => ({
      kind,
      subtotal,
      byAccount,
      rows: rows.map((row) => [row.id, row.amount, row.net]),
    }));
    return { summary: sheet.summary, control: sheet.control, blocks, totals, tithe, differences, entryCount };
  };

  it('is marked as pending while no meeting has taken the reversal, and the figures do not change', async () => {
    const before = await figures();
    await reverseTithe();

    const { movements, sheet } = (await getMinutes(db, a.pastorId, second))!;
    expect(movements.map((row) => [row.concept, row.laterReversal])).toEqual([
      ['Ofrenda que se había olvidado', null],
      ['Diezmo', { takenBy: null }],
      ['Diezmo de diezmos', null],
    ]);
    // The row of its block carries the mark too.
    expect(sheet.blocks[0].rows[0].laterReversal).toEqual({ takenBy: null });
    expect(await figures()).toEqual(before);
  });

  it('says which meeting took the reversal, and the figures do not change', async () => {
    const before = await figures();
    await reverseTithe();
    const third = await meeting(a, '2026-12-20T20:00:00Z');
    await close(a, third);

    expect((await titheOf(a.pastorId)).laterReversal).toMatchObject({
      takenBy: { id: third, fortnight: '2026-12-15', opening: false },
    });
    expect(await figures()).toEqual(before);
    // The reversal itself is in the minutes that took it, and nobody reversed it.
    const { sheet } = (await getMinutes(db, a.pastorId, third))!;
    expect(sheet.blocks.find((block) => block.kind === 'REVERSALS')!.rows).toMatchObject([
      { reverses: { fortnight: '2026-11-30' }, laterReversal: null },
    ]);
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
