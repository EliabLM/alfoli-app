import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createMember,
  getLedger,
  getReconciliations,
  listFunds,
  openOpeningBalances,
  openReconciliation,
  noteRealMoney,
  recordEnvelope,
  recordIncome,
  saveOpeningBalances,
} from './treasury';

// Spec 113, stories 34 to 38: the totals of tithes, read by the reconciliation and by the book.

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

const tithesFund = async (church = a) => (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
const member = (church = a) => createMember(db, church.treasurerId, { name: 'Familia Inventada', type: 'FAMILY' });
const tithe = async (amount: string, where: 'cash' | 'nequi', memberId: string, church = a) =>
  recordIncome(db, church.treasurerId, {
    date: '2026-12-15', concept: '', amount, fundId: await tithesFund(church), incomeClass: 'TITHE', accountId: where === 'cash' ? church.cashId : church.nequiId, memberId,
  });
const meet = () => openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
const close = (reconciliationId: string) => closeReconciliation(db, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });
/** The reconciliation screen and the book give the same totals. */
async function totals(userId = a.treasurerId) {
  const { titheTotals } = await getReconciliations(db, userId);
  expect((await getLedger(db, userId)).titheTotals).toEqual(titheTotals);
  return titheTotals;
}

async function loadOpening(amount: string) {
  const opening = await openOpeningBalances(db, a.treasurerId, new Date('2026-11-29T20:00:00Z'));
  await saveOpeningBalances(db, a.treasurerId, {
    reconciliationId: opening.id,
    date: '2026-11-29',
    balances: [{ fundId: await tithesFund(), accountId: a.cashId, amount }],
  });
  return opening;
}

describe('with no closed reconciliation', () => {
  it('the previous balance is zero without opening balances', async () => {
    const family = await member();
    await tithe('80.000', 'cash', family.id);

    expect(await totals()).toEqual({
      fortnight: { total: 8_000_000n, envelopes: 8_000_000n, transfers: 0n, reversals: 0n },
      previous: { balance: 0n, closed: null },
    });
  });

  it('is the opening balance of the fund while its reconciliation is still open', async () => {
    await loadOpening('500.000');

    expect((await totals()).previous).toEqual({ balance: 50_000_000n, closed: null });
  });
});

describe('with closed reconciliations', () => {
  it('keeps the balance the last closing left, and the fortnight follows each envelope', async () => {
    const family = await member();
    await tithe('300.000', 'cash', family.id);
    await tithe('200.000', 'nequi', family.id);
    await close((await meet()).id);

    const meeting = await meet();
    // 500.000 less the 50.000 the closing moved to the Diezmo de diezmos.
    expect(await totals()).toEqual({
      fortnight: { total: 0n, envelopes: 0n, transfers: 0n, reversals: 0n },
      previous: { balance: 45_000_000n, closed: { fortnight: '2026-11-30', opening: false } },
    });
    const left = (await getLedger(db, a.treasurerId)).byFund.find((fund) => fund.name === 'General')!.balance;
    expect(left).toBe(45_000_000n);

    await recordEnvelope(db, a.treasurerId, { reconciliationId: meeting.id, memberId: family.id, amount: '120.000' });
    await tithe('30.000', 'nequi', family.id);

    expect(await totals()).toMatchObject({
      fortnight: { total: 15_000_000n, envelopes: 12_000_000n, transfers: 3_000_000n },
      previous: { balance: 45_000_000n },
    });
  });

  it('after the opening one, it is what the opening one left', async () => {
    const opening = await loadOpening('500.000');
    for (const [accountId, amount] of [[a.cashId, '500.000'], [a.nequiId, '0']]) {
      await noteRealMoney(db, a.treasurerId, { reconciliationId: opening.id, accountId, amount, note: '' });
    }
    await close(opening.id);

    expect((await totals()).previous).toMatchObject({ balance: 50_000_000n, closed: { opening: true } });
  });
});

it('the pastor reads them, and another church sees none of it', async () => {
  const family = await member();
  await tithe('300.000', 'cash', family.id);
  await close((await meet()).id);
  await tithe('70.000', 'cash', family.id);

  expect(await totals(a.pastorId)).toMatchObject({ fortnight: { total: 7_000_000n }, previous: { balance: 27_000_000n } });
  expect(await totals(b.treasurerId)).toEqual({
    fortnight: { total: 0n, envelopes: 0n, transfers: 0n, reversals: 0n },
    previous: { balance: 0n, closed: null },
  });
});
