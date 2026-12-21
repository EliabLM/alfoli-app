import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { ledger, type Entry } from './ledger';
import { accountNet, filterOptions, filterRows, type LedgerFilters } from './ledger-filters';
import { entryPosition, ledgerPage } from './ledger-page';
import { rangeSummary } from './range-summary';

const fund = (id: string, name: string, extra: Partial<Fund> = {}): Fund => ({ id, name, kind: 'REGULAR', active: true, restricted: false, ...extra });
const funds = [fund('f-gn', 'General', { kind: 'GENERAL' }), fund('f-pt', 'Protemplo')];
const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
];

const entry = (id: string, extra: Partial<Entry> = {}): Entry => ({
  id,
  type: 'INCOME',
  date: '2026-12-06',
  concept: id,
  amount: 1_000_00n,
  fundId: 'f-gn',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date('2026-12-06T12:00:00Z'),
  reconciliationId: null,
  ...extra,
});

describe('entryPosition', () => {
  it('follows the order of the book: the date, then when it was recorded, then the id', () => {
    const entries = [
      entry('e-5', { date: '2027-01-02', recordedAt: new Date('2026-12-01T00:00:00Z') }),
      entry('e-1', { date: '2026-11-30', recordedAt: new Date('2026-12-31T00:00:00Z') }),
      entry('e-3', { recordedAt: new Date('2026-12-06T09:00:00.010Z') }),
      entry('e-2', { recordedAt: new Date('2026-12-06T09:00:00.009Z') }),
      entry('e-4', { recordedAt: new Date('2026-12-06T09:00:00.010Z') }),
    ];
    const byPosition = [...entries].sort((a, b) => (entryPosition(a) < entryPosition(b) ? -1 : 1));

    expect(byPosition.map(({ id }) => id)).toEqual(['e-1', 'e-2', 'e-3', 'e-4', 'e-5']);
    expect(ledger(funds, entries, { accounts }).rows.map(({ id }) => id)).toEqual(byPosition.map(({ id }) => id));
  });
});

const day = (index: number) => `2026-${String(1 + ((index * 7) % 12)).padStart(2, '0')}-${String(1 + ((index * 5) % 28)).padStart(2, '0')}`;

const KINDS: ((index: number) => Partial<Entry>)[] = [
  (index) => ({ incomeClass: 'TITHE', memberId: index % 2 ? 'm-1' : 'm-2' }),
  () => ({ incomeClass: 'OFFERING', accountId: 'a-nt' }),
  () => ({ type: 'EXPENSE', ministryId: 'mi-adm', lineItemId: 'li-aseo' }),
  () => ({ type: 'ACCOUNT_TRANSFER', toAccountId: 'a-nt' }),
  () => ({ type: 'FUND_TRANSFER', toFundId: 'f-pt' }),
  () => ({ type: 'REVERSAL', reversedType: 'ACCOUNT_TRANSFER', toAccountId: 'a-nt', reversalReason: 'Repetido' }),
  () => ({ type: 'REVERSAL', reversedType: 'EXPENSE', ministryId: 'mi-adm', lineItemId: 'li-aseo', reversalReason: 'Repetido' }),
];

const entries = Array.from({ length: 200 }, (_, index) =>
  entry(`e-${String(index).padStart(3, '0')}`, {
    date: day(index),
    amount: BigInt(1 + index * 37) * 1_000n,
    recordedAt: new Date(Date.UTC(2026, 11, 31, 0, 0, index % 50)),
    reconciliationId: index % 3 ? 'r-1' : null,
    ...KINDS[index % KINDS.length](index),
  }),
);
const catalog = (id: string, name: string) => ({ id, name, active: true, protected: false });
const whole = (from: readonly Entry[] = entries) =>
  ledger(funds, from, {
    ministries: [catalog('mi-adm', 'Administración')],
    lineItems: [catalog('li-aseo', 'Aseo')],
    members: [
      { id: 'm-1', name: 'Rincón Ortega', type: 'FAMILY', active: true },
      { id: 'm-2', name: 'Galvis Mora', type: 'FAMILY', active: false },
    ],
    accounts,
    fundId: 'f-gn',
  });

describe('ledgerPage', () => {
  it('opens with the 30 latest entries, each with the balance it has in the whole book', () => {
    const book = whole();
    const { page } = ledgerPage(book, entries, accounts);

    expect(page.rows).toEqual([...book.rows].reverse().slice(0, 30));
    expect(page.total).toBe(200);
    expect(page.nextCursor).not.toBeNull();
  });

  it('keeps the figures and the counts of the whole book', () => {
    const { rows, ...figures } = whole();

    expect(ledgerPage({ rows, ...figures }, entries, accounts)).toMatchObject({
      ...figures,
      entryCount: 200,
      pendingCount: rows.filter((row) => !row.reconciled).length,
    });
  });

  const FILTERS: LedgerFilters[] = [
    {},
    { accountId: 'a-ef' },
    { accountId: 'a-nt' },
    { ministryId: 'mi-adm' },
    { lineItemId: 'li-aseo' },
    { memberId: 'm-2' },
    { status: 'PENDING' },
    { status: 'RECONCILED', accountId: 'a-nt' },
    { ministryId: 'mi-adm', status: 'PENDING', accountId: 'a-ef' },
  ];

  it.each(FILTERS)('with %j, the pages together are the whole book filtered, with the same figures', (filters) => {
    const book = whole();
    const { rows, ...figures } = book;
    const expected = filterRows(rows, filters).reverse();
    const pages = [];
    let after: string | undefined;
    do {
      const next = ledgerPage(book, entries, accounts, { filters, after });
      expect(next).toMatchObject(figures);
      expect(next.page.total).toBe(expected.length);
      pages.push(next.page.rows);
      after = next.page.nextCursor ?? undefined;
    } while (after);

    expect(pages.flat()).toEqual(expected);
    expect(pages).toHaveLength(Math.max(1, Math.ceil(expected.length / 30)));
  });

  it('shows a transfer between accounts in both accounts, with its sign in each one', () => {
    const transfer = [entry('e-tr', { type: 'ACCOUNT_TRANSFER', toAccountId: 'a-nt', amount: 5_000_00n })];
    const inAccount = (accountId: string) => ledgerPage(whole(transfer), transfer, accounts, { filters: { accountId } }).page.rows;

    expect(inAccount('a-ef').map((row) => accountNet(row, 'a-ef'))).toEqual([-5_000_00n]);
    expect(inAccount('a-nt').map((row) => accountNet(row, 'a-nt'))).toEqual([5_000_00n]);
  });

  it('goes on from the cursor when an entry is recorded, corrected or deleted between pages', () => {
    const first = ledgerPage(whole(), entries, accounts).page;
    const after = first.nextCursor!;
    const seen = first.rows.map((row) => row.id);
    const rest = [...whole().rows].reverse().slice(30);
    const next = (changed: Entry[]) => ledgerPage(whole(changed), changed, accounts, { after }).page.rows.map((row) => row.id);
    const restIds = rest.slice(0, 30).map((row) => row.id);

    expect(next([...entries, entry('e-new', { date: '2026-12-31' })])).toEqual(restIds);
    expect(next(entries.filter((item) => item.id !== seen.at(-1)))).toEqual(restIds);
    expect(next(entries.map((item) => (item.id === seen[3] ? { ...item, amount: 9_000_00n } : item)))).toEqual(restIds);
  });

  it('offers what the whole book has, and says which filters it applied', () => {
    const book = whole();
    const { filters, options } = ledgerPage(book, entries, accounts, { filters: { memberId: 'm-2', status: 'PENDING' } });

    expect(options).toEqual(filterOptions(book.rows, accounts));
    expect(filters).toEqual({ memberId: 'm-2', status: 'PENDING' });
  });

  it('sums the range over all that passes the filters, not over the page', () => {
    const book = whole();
    const filters: LedgerFilters = { from: '2026-02-01', to: '2026-11-30' };
    const first = ledgerPage(book, entries, accounts, { filters });

    expect(first.page.total).toBeGreaterThan(30);
    expect(first.summary).toEqual(rangeSummary(book.rows, filters));
    expect(first.summary?.income).toBeGreaterThan(0n);
    expect(ledgerPage(book, entries, accounts, { filters, after: first.page.nextCursor! }).summary).toEqual(first.summary);
  });

  it('sums the range with the filters it applied, and has no summary without dates', () => {
    const book = whole();
    const dates: LedgerFilters = { from: '2026-02-01', to: '2026-11-30' };

    expect(ledgerPage(book, entries, accounts, { filters: { ...dates, ministryId: 'mi-borrado' } }).summary).toEqual(
      rangeSummary(book.rows, dates),
    );
    expect(ledgerPage(book, entries, accounts, { filters: { accountId: 'a-nt' } }).summary).toBeNull();
  });

  it('ignores a filter the book does not have', () => {
    const { page, filters } = ledgerPage(whole(), entries, accounts, { filters: { ministryId: 'mi-borrado', accountId: 'a-otra' } });

    expect(filters).toEqual({});
    expect(page.total).toBe(200);
  });

  it('keeps the page size after saving, and brings the entry just saved apart if it is further down', () => {
    const book = whole();
    const newestFirst = [...book.rows].reverse();
    const old = newestFirst.findIndex((row) => row.memberId === 'm-1' && row.date < '2026-04-01');
    const showing = newestFirst[old].id;
    const asked = (filters: LedgerFilters) => ledgerPage(book, entries, accounts, { filters, showing });

    expect(old).toBeGreaterThan(30);
    expect(asked({}).page.rows.map((row) => row.id)).toEqual(newestFirst.slice(0, 30).map((row) => row.id));
    expect(asked({}).saved).toEqual({ row: newestFirst[old], position: old });
    expect(asked({ accountId: 'a-nt' }).saved).toBeUndefined();
    expect(asked({ accountId: 'a-nt' }).page.rows).toHaveLength(30);
  });

  it('brings nothing apart when the entry just saved is on the page, or does not exist', () => {
    const book = whole();
    const newest = [...book.rows].reverse()[29];

    expect(ledgerPage(book, entries, accounts, { showing: newest.id }).saved).toBeUndefined();
    expect(ledgerPage(book, entries, accounts, { showing: newest.id }).page.rows.at(-1)).toEqual(newest);
    expect(ledgerPage(book, entries, accounts, { showing: 'e-borrado' }).saved).toBeUndefined();
    expect(ledgerPage(book, entries, accounts, { showing: 'e-borrado' }).page.rows).toHaveLength(30);
  });
});
