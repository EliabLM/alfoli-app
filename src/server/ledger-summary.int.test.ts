import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { LedgerSummary } from '@/domain/ledger-summary';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createMember,
  createMinistry,
  deleteEntry,
  editEntry,
  getMinutes,
  getReconciliations,
  listFunds,
  openReconciliation,
  recordAccountTransfer,
  recordExpense,
  recordIncome,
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

const generalId = async (church: Church) => (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;

const incomeInput = async (church: Church, incomeClass: 'TITHE' | 'OFFERING', amount: string, extra: Record<string, unknown> = {}) => ({
  date: '2026-12-15',
  concept: '',
  amount,
  fundId: await generalId(church),
  incomeClass,
  accountId: church.cashId,
  ...(incomeClass === 'TITHE' && !extra.memberId && { anonymous: true }),
  ...extra,
});
const income = async (church: Church, incomeClass: 'TITHE' | 'OFFERING', amount: string, extra: Record<string, unknown> = {}) =>
  recordIncome(db, church.treasurerId, await incomeInput(church, incomeClass, amount, extra));

const meet = (church: Church) => openReconciliation(db, church.treasurerId, new Date('2026-12-16T20:00:00Z'));
const close = (church: Church, reconciliationId: string) =>
  closeReconciliation(db, church.treasurerId, { reconciliationId, attendeeIds: [church.treasurerId] });
const summary = async (userId: string) => (await getReconciliations(db, userId)).open!.ledgerSummary;
const rowsOf = (shown: LedgerSummary) => [
  shown.cashTithes,
  shown.digitalTithes,
  shown.cashOfferings,
  shown.digitalOfferings,
  shown.expenses,
  shown.others,
];

describe('what the book brings to the open reconciliation', () => {
  it('follows what is recorded, corrected and deleted in the book with the reconciliation open', async () => {
    await meet(a);
    const offering = await income(a, 'OFFERING', '60.000');
    const tithe = await income(a, 'TITHE', '300.000', { accountId: a.nequiId });
    expect(await summary(a.treasurerId)).toMatchObject({
      cashOfferings: { count: 1, total: 6_000_000n, lines: [{ id: offering.id, accountName: 'Efectivo' }] },
      digitalTithes: { count: 1, total: 30_000_000n },
      tithes: { count: 1, total: 30_000_000n },
    });

    await editEntry(db, a.treasurerId, tithe.id, {
      ...(await incomeInput(a, 'TITHE', '250.000')),
      memberId: '',
      ministryId: '',
      lineItemId: '',
      relatedParty: false,
    });
    await deleteEntry(db, a.treasurerId, offering.id);

    expect(await summary(a.treasurerId)).toMatchObject({
      cashTithes: { count: 1, total: 25_000_000n },
      digitalTithes: { count: 0, total: 0n },
      offerings: { count: 0, total: 0n },
    });
  });

  it('has in its rows exactly the entries the closing takes', async () => {
    const reversed = await income(a, 'TITHE', '30.000');
    const first = await meet(a);
    await close(a, first.id);
    const ministry = await createMinistry(db, a.treasurerId, { name: 'Infantil' });
    const member = await createMember(db, a.treasurerId, { name: 'Marta Inventada', type: 'PERSON' });
    await income(a, 'TITHE', '300.000', { memberId: member.id });
    await income(a, 'OFFERING', '45.000', { accountId: a.nequiId });
    const common = { date: '2026-12-15', fundId: await generalId(a) };
    await recordExpense(db, a.treasurerId, {
      ...common,
      concept: 'Aseo',
      amount: '40.000',
      accountId: a.cashId,
      ministryId: ministry.id,
      lineItemId: '',
      relatedParty: false,
    });
    await recordAccountTransfer(db, a.treasurerId, { ...common, concept: '', amount: '200.000', fromAccountId: a.cashId, toAccountId: a.nequiId });
    await reverseEntry(db, a.treasurerId, reversed.id, { reason: 'Se anotó de más' });
    const second = await meet(a);

    const shown = await summary(a.treasurerId);
    expect(shown.cashTithes.lines[0]).toMatchObject({ memberName: 'Marta Inventada' });
    expect(shown.others).toMatchObject({ count: 2, total: -3_000_000n });
    expect(await summary(a.pastorId)).toEqual(shown);
    await close(a, second.id);

    const taken = (await getMinutes(db, a.treasurerId, second.id))!.movements;
    const fromTheBook = taken.filter((line) => !line.distribution);
    expect(taken).toHaveLength(fromTheBook.length + 1);
    expect(fromTheBook).toHaveLength(5);
    expect(rowsOf(shown).flatMap((row) => row.lines.map((line) => line.id)).toSorted()).toEqual(fromTheBook.map((line) => line.id).toSorted());
  });

  it('brings nothing of another church', async () => {
    await income(a, 'TITHE', '900.000');
    await income(a, 'OFFERING', '80.000');
    await meet(a);
    await meet(b);

    expect(rowsOf(await summary(b.treasurerId)).map(({ count, total }) => [count, total])).toEqual(Array(6).fill([0, 0n]));
    expect((await summary(a.treasurerId)).tithes).toEqual({ count: 1, total: 90_000_000n });
  });
});
