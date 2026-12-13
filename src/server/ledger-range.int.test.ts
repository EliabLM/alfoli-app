import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import type { LedgerFilters } from '@/domain/ledger-filters';
import { createDb } from './db';
import {
  closeReconciliation,
  getLedger,
  getLedgerPage,
  inChurchOf,
  listFunds,
  listMinistries,
  openReconciliation,
  reverseEntry,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

async function churchWithHistory(name: string): Promise<Church> {
  const church = await makeChurch(db, name);
  const { churchId, treasurerId, cashId, nequiId } = church;
  const fundId = (await listFunds(db, treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  const ministryId = (await listMinistries(db, treasurerId, { activeOnly: true }))[0].id;
  const day = (month: number, date: number) => new Date(Date.UTC(2026, month - 1, date));
  const base = (concept: string, date: Date, pesos: number, accountId: string) => ({
    id: randomUUID(),
    churchId,
    fundId,
    date,
    concept: `${name} ${concept}`,
    amount: `${pesos}.00`,
    accountId,
    recordedBy: treasurerId,
  });
  const expense = (concept: string, date: Date, pesos: number, accountId: string) => ({
    ...base(concept, date, pesos, accountId),
    type: 'EXPENSE' as const,
    ministryId,
  });
  const data = [
    expense('arriendo de octubre', day(10, 20), 30_000, cashId),
    ...Array.from({ length: 40 }, (_, index) => ({
      ...base(`ofrenda ${index}`, day(11, 1 + (index % 28)), 1_000, cashId),
      type: 'INCOME' as const,
      incomeClass: 'OFFERING' as const,
    })),
    expense('gasto de noviembre', day(11, 10), 5_000, nequiId),
    { ...base('consignación', day(11, 30), 7_000, cashId), type: 'ACCOUNT_TRANSFER' as const, toAccountId: nequiId },
  ];
  await inChurchOf(db, treasurerId, ({ tx }) => tx.entry.createMany({ data }));
  const { id: reconciliationId } = await openReconciliation(db, treasurerId, new Date('2026-11-30T20:00:00Z'));
  await closeReconciliation(db, treasurerId, { reconciliationId, attendeeIds: [treasurerId] });
  const rent = (await getLedger(db, treasurerId)).rows.find((row) => row.concept === `${name} arriendo de octubre`)!;
  await reverseEntry(db, treasurerId, rent.id, { reason: 'Cobro repetido' }, new Date('2026-12-02T15:00:00Z'));
  return church;
}

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await churchWithHistory('Iglesia A');
  b = await churchWithHistory('Iglesia B');
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const november: LedgerFilters = { from: '2026-11-01', to: '2026-11-30' };
const read = (userId: string, filters: LedgerFilters) => getLedgerPage(db, userId, { filters });

describe('the book, by dates and by kind', () => {
  it('filters the whole history and sums the range over all of it, not over the page', async () => {
    const { page, summary } = await read(a.treasurerId, november);
    const { rows } = await getLedger(db, a.treasurerId);
    const last = rows.filter((row) => row.date <= november.to!).at(-1)!;

    expect(page.total).toBe(42);
    expect(page.rows).toHaveLength(30);
    expect(summary).toEqual({ income: 4_000_000n, expense: 500_000n, balances: { before: -3_000_000n, after: last.balance } });
  });

  it('adds up with a reversal whose original is out of the range', async () => {
    const { page, summary } = await read(a.treasurerId, { from: '2026-12-01', to: '2026-12-31' });
    const { total } = await getLedger(db, a.treasurerId);

    expect(page.rows.map((row) => row.type)).toEqual(['REVERSAL']);
    expect(summary).toEqual({ income: 3_000_000n, expense: 0n, balances: { before: total - 3_000_000n, after: total } });
  });

  it('counts the transfer between accounts only with the account', async () => {
    expect((await read(a.treasurerId, { ...november, accountId: a.nequiId })).summary).toEqual({
      income: 700_000n,
      expense: 500_000n,
      balances: { before: 0n, after: 200_000n },
    });
  });

  it('with a kind, shows its rows and only its income and expense', async () => {
    const { page, summary } = await read(a.treasurerId, { ...november, kinds: ['EXPENSE', 'ACCOUNT_TRANSFER'] });

    expect(page.rows.map((row) => row.concept)).toEqual(['Iglesia A consignación', 'Iglesia A gasto de noviembre']);
    expect(summary).toEqual({ income: 0n, expense: 500_000n, balances: null });
    expect((await read(a.treasurerId, { kinds: ['REVERSAL'] })).page.total).toBe(1);
  });

  it('is the same for the pastor, and each church only sums its own', async () => {
    expect((await read(a.pastorId, november)).summary).toEqual((await read(a.treasurerId, november)).summary);

    const other = await read(b.treasurerId, november);
    expect(other.page.total).toBe(42);
    expect(other.page.rows.every((row) => row.concept.startsWith('Iglesia B'))).toBe(true);
    expect(other.summary?.income).toBe(4_000_000n);
  });
});
