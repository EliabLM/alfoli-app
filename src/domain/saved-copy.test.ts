import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { ledger, type Entry } from './ledger';
import { ledgerPage } from './ledger-page';
import { copyTimeLabel, ledgerCopyPart, mergeLedgerCopy, savedLedgerPage } from './saved-copy';

const funds: Fund[] = [{ id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false }];
const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
];

const entry = (index: number, extra: Partial<Entry> = {}): Entry => ({
  id: `e-${String(index).padStart(3, '0')}`,
  type: index % 4 === 3 ? 'EXPENSE' : 'INCOME',
  incomeClass: index % 4 === 3 ? null : index % 2 ? 'TITHE' : 'OFFERING',
  date: `2026-${String(1 + (index % 12)).padStart(2, '0')}-${String(1 + ((index * 7) % 28)).padStart(2, '0')}`,
  concept: `Movimiento ${index}`,
  amount: BigInt(1 + index * 13) * 1_000n,
  fundId: 'f-gn',
  accountId: index % 5 ? 'a-ef' : 'a-nt',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date(Date.UTC(2026, 11, 20, 0, 0, index % 40)),
  reconciliationId: index % 3 ? 'r-1' : null,
  ...extra,
});

const entries = Array.from({ length: 120 }, (_, index) => entry(index));
const book = ledger(funds, entries, { accounts });
const firstPage = ledgerPage(book, entries, accounts).page;

describe('the part of the Libro that goes into the Copia guardada', () => {
  it('keeps every pending row and the rows that were shown, and nothing else', () => {
    const copy = ledgerCopyPart(book, entries, firstPage.rows, 7);
    const pending = book.rows.filter((row) => !row.reconciled).map(({ id }) => id);
    const shown = firstPage.rows.map(({ id }) => id);

    expect(new Set(copy.rows.map(({ id }) => id))).toEqual(new Set([...pending, ...shown]));
    expect(Object.keys(copy.positions).sort()).toEqual(copy.rows.map(({ id }) => id).sort());
    expect(copy.revision).toBe(7);
    expect(copy.total).toBe(book.total);
    expect(copy.byAccount).toEqual(book.byAccount);
  });

  it('adds the rows of another page of the same revision and starts over with a new revision', () => {
    const second = ledgerPage(book, entries, accounts, { after: firstPage.nextCursor! }).page.rows;
    const saved = ledgerCopyPart(book, entries, firstPage.rows, 7);

    const merged = mergeLedgerCopy(saved, ledgerCopyPart(book, entries, second, 7));
    expect(merged.rows.map(({ id }) => id)).toEqual(
      book.rows.filter((row) => merged.rows.some(({ id }) => id === row.id)).map(({ id }) => id),
    );
    expect(merged.rows).toHaveLength(new Set([...saved.rows, ...second].map(({ id }) => id)).size);

    const changed = mergeLedgerCopy(merged, ledgerCopyPart(book, entries, [], 8));
    expect(changed.rows.map(({ id }) => id)).toEqual(book.rows.filter((row) => !row.reconciled).map(({ id }) => id));
    expect(changed.revision).toBe(8);
  });
});

describe('the Libro built from the Copia guardada', () => {
  const everything = ledgerCopyPart(book, entries, book.rows, 7);

  it('is the same page the server gives when the copy has the whole book, without the summary of a range', () => {
    for (const request of [{}, { filters: { status: 'pending' as const } }, { filters: { accountId: 'a-nt' } }, { after: firstPage.nextCursor! }]) {
      expect(savedLedgerPage(everything, accounts, request)).toEqual({ ...ledgerPage(book, entries, accounts, request), summary: null });
    }
    expect(savedLedgerPage(everything, accounts, { filters: { from: '2026-03-01', to: '2026-06-30' } }).summary).toBeNull();
  });

  it('with only the pending rows still has the balances and the pending count of the whole book', () => {
    const page = savedLedgerPage(ledgerCopyPart(book, entries, [], 7), accounts);
    const server = ledgerPage(book, entries, accounts);

    expect(page.total).toBe(server.total);
    expect(page.byAccount).toEqual(server.byAccount);
    expect(page.pendingCount).toBe(server.pendingCount);
    expect(page.page.rows.every((row) => !row.reconciled)).toBe(true);
    expect(page.page.rows.map(({ balance }) => balance)).toEqual(
      server.page.rows.filter((row) => !row.reconciled).slice(0, page.page.rows.length).map(({ balance }) => balance),
    );
  });
});

describe('the time of the copy', () => {
  it('says today or the day, and the hour in Bogotá', () => {
    const savedAt = new Date('2026-12-20T13:47:00Z');
    expect(copyTimeLabel(savedAt, new Date('2026-12-20T22:00:00Z'))).toBe('Copia guardada de hoy, 8:47 a. m.');
    expect(copyTimeLabel(savedAt, new Date('2026-12-21T14:00:00Z'))).toBe('Copia guardada del 20-dic-2026, 8:47 a. m.');
  });
});
