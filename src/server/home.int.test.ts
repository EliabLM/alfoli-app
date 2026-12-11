import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createFund,
  getHome,
  getMinutes,
  listFunds,
  listLineItems,
  noteRealMoney,
  openOpeningBalances,
  openReconciliation,
  recordIncome,
  recordOutflow,
  reverseEntry,
  saveDistribution,
  saveOpeningBalances,
} from './treasury';

// Issue 182: the home page (Inicio) and its block Para la próxima reunión.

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

const fundId = async (kind: string, church = a) => (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === kind)!.id;
const income = async (kind: 'TITHE' | 'OFFERING', amount: string, church = a) =>
  recordIncome(db, church.treasurerId, {
    date: '2026-12-04',
    concept: kind === 'TITHE' ? '' : 'Ofrenda de prueba',
    amount,
    fundId: await fundId('GENERAL', church),
    incomeClass: kind,
    accountId: church.cashId,
    anonymous: kind === 'TITHE',
  });

const meetingDay = new Date('2026-12-06T20:00:00Z');
const meet = (church = a) => openReconciliation(db, church.treasurerId, meetingDay);
const close = (reconciliationId: string) => closeReconciliation(db, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });
const homeOf = (userId: string, now = new Date('2026-12-09T15:00:00Z')) => getHome(db, userId, now);

describe('the home page of a church', () => {
  it('adds up the pending tithes and offerings, net of a reversal, and names the fortnight a meeting today would close', async () => {
    const reversed = await income('TITHE', '300.000');
    const first = await meet();
    await close(first.id);

    await income('TITHE', '500.000');
    await income('OFFERING', '40.000');
    await reverseEntry(db, a.treasurerId, reversed.id, { reason: 'Se anotó de más' });

    expect(await homeOf(a.treasurerId)).toMatchObject({
      canWrite: true,
      lastMeeting: expect.objectContaining({ reconciliationId: first.id }),
      nextMeeting: {
        // The meeting of 6-dic closed the quincena del 30-nov, and one held on 9-dic would be of that one too.
        fortnight: 'Quincena del 30 de noviembre',
        skippedWarning: null,
        pending: {
          tithes: 20_000_000n,
          offerings: 4_000_000n,
          total: 24_000_000n,
          count: '1 diezmo y 1 ofrenda registrados, aún sin conciliar.',
        },
        open: null,
        nextStep: null,
      },
    });
  });

  it('names the same fortnight as the reconciliation opened that day (issue 194)', async () => {
    await close((await meet()).id);
    const now = new Date('2026-12-10T15:00:00Z');
    const named = (await homeOf(a.treasurerId, now)).nextMeeting.fortnight;

    const opened = await openReconciliation(db, a.treasurerId, now);

    expect(named).toBe('Quincena del 30 de noviembre');
    expect((await homeOf(a.treasurerId, now)).nextMeeting.open).toEqual({
      id: opened.id,
      label: 'Conciliación en curso: quincena del 30 de noviembre',
    });
  });

  it('with a reconciliation open, offers to go on with it', async () => {
    const open = await meet();

    expect((await homeOf(a.treasurerId)).nextMeeting.open).toEqual({
      id: open.id,
      label: 'Conciliación en curso: quincena del 30 de noviembre',
    });
  });

  it('the pastor reads the same, without the buttons', async () => {
    await income('TITHE', '120.000');

    const pastor = await homeOf(a.pastorId);
    expect(pastor.canWrite).toBe(false);
    expect(pastor.nextMeeting).toEqual((await homeOf(a.treasurerId)).nextMeeting);
  });

  it('shows nothing of another church', async () => {
    await income('TITHE', '900.000');
    await income('OFFERING', '70.000');
    const first = await meet();
    await close(first.id);
    await income('TITHE', '250.000');
    await createFund(db, a.treasurerId, { name: 'Protemplo', openingBalance: '95.000' });
    await meet();

    expect(await homeOf(b.treasurerId)).toEqual({
      canWrite: true,
      balances: {
        general: {
          total: 0n,
          byAccount: [
            { accountId: b.cashId, name: 'Efectivo', balance: 0n },
            { accountId: b.nequiId, name: 'Nequi del tesorero', balance: 0n },
          ],
        },
        funds: [{ id: await fundId('TITHE_OF_TITHES', b), name: 'Diezmo de diezmos', balance: 0n }],
        openingNote: null,
      },
      lastMeeting: null,
      trend: null,
      nextMeeting: {
        fortnight: 'Quincena del 30 de noviembre',
        skippedWarning: null,
        pending: null,
        open: null,
        nextStep: 'Registre los diezmos de la quincena y haga el primer conteo.',
      },
    });
  });
});

describe('the balances of the home page (issue 183)', () => {
  it('a new church reads the balances it started with, the funds in the order of the screen Fondos', async () => {
    const general = await fundId('GENERAL');
    await saveOpeningBalances(db, a.treasurerId, {
      reconciliationId: (await openOpeningBalances(db, a.treasurerId, meetingDay)).id,
      date: '2026-12-01',
      balances: [
        { fundId: general, accountId: a.cashId, amount: '1.250.000' },
        { fundId: general, accountId: a.nequiId, amount: '340.000' },
      ],
    });
    const temple = await createFund(db, a.treasurerId, { name: 'Protemplo', openingBalance: '95.000' });
    const children = await createFund(db, a.treasurerId, { name: 'Gabinete infantil' });

    expect((await homeOf(a.treasurerId)).balances).toEqual({
      general: {
        total: 159_000_000n,
        byAccount: [
          { accountId: a.cashId, name: 'Efectivo', balance: 125_000_000n },
          { accountId: a.nequiId, name: 'Nequi del tesorero', balance: 34_000_000n },
        ],
      },
      funds: [
        { id: await fundId('TITHE_OF_TITHES'), name: 'Diezmo de diezmos', balance: 0n },
        { id: children.id, name: 'Gabinete infantil', balance: 0n },
        { id: temple.id, name: 'Protemplo', balance: 9_500_000n },
      ],
      openingNote: 'Con los saldos iniciales que cargó.',
    });
  });

  it('subtracts the outflows of a fund, and the pastor reads the same', async () => {
    const temple = await createFund(db, a.treasurerId, { name: 'Protemplo', openingBalance: '95.000' });
    await recordOutflow(db, a.treasurerId, temple.id, { date: '2026-12-05', concept: 'Compra de prueba', amount: '20.000' });
    await income('TITHE', '120.000');

    const { balances } = await homeOf(a.pastorId);

    expect(balances.general.total).toBe(12_000_000n);
    expect(balances.funds.find((fund) => fund.id === temple.id)?.balance).toBe(7_500_000n);
    expect(balances).toEqual((await homeOf(a.treasurerId)).balances);
  });
});

// Issue 184: the block Última reunión.
describe('the last meeting on the home page', () => {
  /** A meeting with 100.000 of tithes, 15.000 distributed and 5.000 missing in cash. */
  async function meetingWithDistribution() {
    await income('TITHE', '100.000');
    const { id } = await meet();
    await noteRealMoney(db, a.treasurerId, { reconciliationId: id, accountId: a.cashId, amount: '95.000', note: 'Falta un recibo' });
    const item = (await listLineItems(db, a.treasurerId)).find((one) => one.kind === 'TITHE_OF_TITHES')!;
    await saveDistribution(db, a.treasurerId, {
      reconciliationId: id,
      lines: [{ id: randomUUID(), lineItemId: item.id, concept: '', ministryId: null, parts: [{ accountId: a.cashId, amount: '15.000' }] }],
    });
    await close(id);
    return id;
  }

  it('reads the figures of its minutes, with what was distributed, what is left and the account that did not square', async () => {
    const id = await meetingWithDistribution();

    const { lastMeeting } = await homeOf(a.treasurerId);

    expect(lastMeeting).toEqual({
      reconciliationId: id,
      fortnight: 'Quincena del 30 de noviembre',
      meeting: 'Reunión del 6-dic-2026',
      summary: {
        tithes: 10_000_000n,
        offerings: 0n,
        fortnight: 10_000_000n,
        previous: 0n,
        total: 10_000_000n,
        distributed: 1_500_000n,
        left: 8_500_000n,
      },
      differences: [{ accountId: a.cashId, account: 'Efectivo', difference: 'Falta $5.000', note: 'Falta un recibo' }],
    });
    expect(lastMeeting!.summary).toEqual((await getMinutes(db, a.treasurerId, id))!.sheet.summary);
  });

  it('is the latest one closed, not the open one', async () => {
    await meetingWithDistribution();
    await income('OFFERING', '40.000');
    const second = await openReconciliation(db, a.treasurerId, new Date('2026-12-20T20:00:00Z'));
    await close(second.id);
    await openReconciliation(db, a.treasurerId, new Date('2027-01-03T20:00:00Z'));

    expect((await homeOf(a.treasurerId, new Date('2027-01-03T21:00:00Z'))).lastMeeting).toMatchObject({
      reconciliationId: second.id,
      meeting: 'Reunión del 20-dic-2026',
      summary: { offerings: 4_000_000n, previous: 8_500_000n },
      differences: [],
    });
  });

  it('the opening balances are not a meeting', async () => {
    const opening = await openOpeningBalances(db, a.treasurerId, meetingDay);
    for (const accountId of [a.cashId, a.nequiId]) {
      await noteRealMoney(db, a.treasurerId, { reconciliationId: opening.id, accountId, amount: '0', note: '' });
    }
    await close(opening.id);

    expect((await homeOf(a.treasurerId)).lastMeeting).toBeNull();
  });

  it('the pastor reads the same, and another church reads nothing of it', async () => {
    await meetingWithDistribution();

    expect((await homeOf(a.pastorId)).lastMeeting).toEqual((await homeOf(a.treasurerId)).lastMeeting);
    expect((await homeOf(b.treasurerId)).lastMeeting).toBeNull();
    expect((await homeOf(b.pastorId)).lastMeeting).toBeNull();
  });
});

// Issue 185: the block Tendencia.
describe('the trend on the home page', () => {
  /** Closes a meeting of the given day with a tithe and an offering; each takes the fortnight before its day. */
  async function meetingOn(day: string, tithe: string, offering: string) {
    await income('TITHE', tithe);
    await income('OFFERING', offering);
    const { id } = await openReconciliation(db, a.treasurerId, new Date(`${day}T20:00:00Z`));
    await close(id);
    return id;
  }

  it('has one bar per closed meeting, oldest first, with its tithes and offerings, the pastor reading the same', async () => {
    const first = await meetingOn('2026-12-06', '100.000', '20.000');
    const second = await meetingOn('2026-12-20', '80.000', '15.000');
    await income('TITHE', '5.000');

    const { trend } = await homeOf(a.treasurerId, new Date('2026-12-22T15:00:00Z'));

    expect(trend?.bars).toEqual([
      { reconciliationId: first, label: '30 nov', fortnight: 'Quincena del 30 de noviembre', tithes: 10_000_000n, offerings: 2_000_000n, total: 12_000_000n },
      { reconciliationId: second, label: '15 dic', fortnight: 'Quincena del 15 de diciembre', tithes: 8_000_000n, offerings: 1_500_000n, total: 9_500_000n },
    ]);
    expect((await homeOf(a.pastorId)).trend).toEqual(trend);
  });

  it('is not there for a church whose only closed reconciliation is the opening balances, nor shows another church', async () => {
    const opening = await openOpeningBalances(db, a.treasurerId, meetingDay);
    for (const accountId of [a.cashId, a.nequiId]) {
      await noteRealMoney(db, a.treasurerId, { reconciliationId: opening.id, accountId, amount: '0', note: '' });
    }
    await close(opening.id);
    expect((await homeOf(a.treasurerId)).trend).toBeNull();

    await meetingOn('2026-12-20', '80.000', '15.000');
    expect((await homeOf(b.treasurerId)).trend).toBeNull();
    expect((await homeOf(b.pastorId)).trend).toBeNull();
  });
});
