import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { closeReconciliation, getHome, listFunds, openReconciliation, recordIncome, reverseEntry } from './treasury';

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

    expect(await homeOf(a.treasurerId)).toEqual({
      canWrite: true,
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
    await meet();

    expect(await homeOf(b.treasurerId)).toEqual({
      canWrite: true,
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
