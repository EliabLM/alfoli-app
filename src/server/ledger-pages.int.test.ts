import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { filterRows, type LedgerFilters } from '@/domain/ledger-filters';
import { createDb } from './db';
import {
  closeReconciliation,
  createLineItem,
  createMember,
  getLedger,
  getLedgerPage,
  inChurchOf,
  listFunds,
  listMinistries,
  openReconciliation,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

type Book = Church & { generalId: string; ids: Required<Omit<LedgerFilters, 'status'>> };

async function churchWithHistory(name: string): Promise<Book> {
  const church = await makeChurch(db, name);
  const { treasurerId, cashId, nequiId } = church;
  const generalId = (await listFunds(db, treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  const ministryId = (await listMinistries(db, treasurerId, { activeOnly: true }))[0].id;
  const lineItemId = (await createLineItem(db, treasurerId, { name: 'Aseo' })).id;
  const memberId = (await createMember(db, treasurerId, { name: `Familia de ${name}`, type: 'FAMILY' })).id;

  const entryOf = (index: number) => {
    const date = new Date(Date.UTC(2026, (index * 7) % 12, 1 + ((index * 5) % 28)));
    const base = { id: randomUUID(), churchId: church.churchId, date, fundId: generalId, accountId: cashId, amount: `${1 + index}000.00`, concept: `${name} ${index}`, recordedBy: treasurerId };
    if (index % 4 === 0) return { ...base, type: 'INCOME' as const, incomeClass: 'TITHE' as const, memberId };
    if (index % 4 === 1) return { ...base, type: 'INCOME' as const, incomeClass: 'OFFERING' as const };
    if (index % 4 === 2) return { ...base, type: 'EXPENSE' as const, ministryId, lineItemId, accountId: nequiId, relatedParty: index % 20 === 2 };
    return { ...base, type: 'ACCOUNT_TRANSFER' as const, accountId: nequiId, toAccountId: cashId };
  };
  const insert = (from: number, to: number) =>
    inChurchOf(db, treasurerId, ({ tx }) => tx.entry.createMany({ data: Array.from({ length: to - from }, (_, index) => entryOf(from + index)) }));
  await insert(0, 60);
  const { id: reconciliationId } = await openReconciliation(db, treasurerId, new Date('2026-12-06T20:00:00Z'));
  await closeReconciliation(db, treasurerId, { reconciliationId, attendeeIds: [treasurerId] });
  await insert(60, 100);
  return { ...church, generalId, ids: { ministryId, lineItemId, memberId, accountId: cashId } };
}

let a: Book;
let b: Book;

beforeEach(async () => {
  await resetDatabase();
  a = await churchWithHistory('Iglesia A');
  b = await churchWithHistory('Iglesia B');
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

async function allPages(userId: string, filters: LedgerFilters) {
  const pages = [await getLedgerPage(db, userId, { filters })];
  for (let { nextCursor } = pages[0].page; nextCursor; { nextCursor } = pages.at(-1)!.page) {
    pages.push(await getLedgerPage(db, userId, { filters, after: nextCursor }));
  }
  return pages;
}

describe('the book, page by page', () => {
  it('has in each page the rows and the figures of the whole book, with any filter', async () => {
    const { rows, ...figures } = await getLedger(db, a.treasurerId);
    expect(figures.overdrawnAccounts).toEqual([a.nequiId]);
    expect(figures.titheTotals.fortnight.total + figures.titheTotals.previous.balance).not.toBe(0n);

    const { accountId, ...others } = a.ids;
    const eachAlone = Object.entries(others).map(([name, id]): LedgerFilters => ({ [name]: id }));
    for (const filters of [{}, { accountId }, { accountId: a.nequiId }, ...eachAlone, { status: 'PENDING' }, { status: 'RECONCILED', accountId }] as LedgerFilters[]) {
      const expected = filterRows(rows, filters).reverse();
      const pages = await allPages(a.treasurerId, filters);

      expect(expected.length).toBeGreaterThan(15);
      expect(pages.flatMap((item) => item.page.rows)).toEqual(expected);
      for (const item of pages) {
        expect(item).toMatchObject(figures);
        expect(item.page.total).toBe(expected.length);
        expect(item.entryCount).toBe(rows.length);
      }
    }
  });

  it('finds an old entry without loading down to its date', async () => {
    const { rows } = await getLedger(db, a.treasurerId);
    const [oldest] = filterRows(rows, { memberId: a.ids.memberId, status: 'RECONCILED' });

    const { page } = await getLedgerPage(db, a.treasurerId, { filters: { memberId: a.ids.memberId, status: 'RECONCILED' } });

    expect(rows.length - rows.findIndex((row) => row.id === oldest.id)).toBeGreaterThan(30);
    expect(page.rows.at(-1)).toEqual(oldest);
  });

  it('is the same for the pastor, and another church never gets into it', async () => {
    expect(await allPages(a.pastorId, {})).toEqual(await allPages(a.treasurerId, {}));

    for (const userId of [b.treasurerId, b.pastorId]) {
      for (const [name, id] of Object.entries(a.ids)) {
        const { filters, page } = await getLedgerPage(db, userId, { filters: { [name]: id } });
        expect(filters).toEqual({});
        expect(page.rows.some((row) => row.concept.startsWith('Iglesia A'))).toBe(false);
      }
      const { nextCursor } = (await getLedgerPage(db, a.treasurerId)).page;
      const after = (await getLedgerPage(db, userId, { after: nextCursor! })).page.rows;
      expect(after.some((row) => row.concept.startsWith('Iglesia A'))).toBe(false);
    }
  });
});
