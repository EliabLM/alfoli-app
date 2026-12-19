import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { ledger, type Entry } from './ledger';
import {
  accountNet,
  filterOptions,
  filterRows,
  filtersToQuery,
  offeredFilters,
  readFilters,
  rowLegs,
  type LedgerFilters,
} from './ledger-filters';

const fund = (id: string, name: string): Fund => ({ id, name, kind: 'REGULAR', active: true, restricted: false });
const funds = [fund('f-of', 'Ofrendas'), fund('f-di', 'Diezmos'), fund('f-pt', 'Protemplo')];
const account = (id: string, name: string, extra: Partial<MoneyAccount> = {}): MoneyAccount => ({ id, name, kind: 'REGULAR', active: true, ...extra });
const accounts = [
  account('a-ef', 'Efectivo', { kind: 'CASH' }),
  account('a-nt', 'Nequi del tesorero'),
  account('a-np', 'Nequi del pastor'),
  account('a-old', 'Cuenta vieja', { active: false }),
];

let recorded = 0;
const entry = (id: string, extra: Partial<Entry> = {}): Entry => ({
  id,
  type: 'INCOME',
  date: '2026-12-06',
  concept: id,
  amount: 1_000_00n,
  fundId: 'f-of',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date(Date.UTC(2026, 11, 6, 12, 0, recorded++)),
  reconciliationId: null,
  ...extra,
});

const entries = [
  entry('offering', { reconciliationId: 'r-1' }),
  entry('tithe', { fundId: 'f-di', accountId: 'a-nt', memberId: 'm-1' }),
  entry('cleaning', { type: 'EXPENSE', ministryId: 'mi-adm', lineItemId: 'li-aseo' }),
  entry('instruments', { type: 'EXPENSE', accountId: 'a-nt', ministryId: 'mi-ala', reconciliationId: 'r-1' }),
  entry('to building', { type: 'FUND_TRANSFER', toFundId: 'f-pt' }),
  entry('to account', { type: 'ACCOUNT_TRANSFER', fundId: 'f-pt', toAccountId: 'a-np' }),
  entry('undo instruments', {
    type: 'REVERSAL',
    reversedType: 'EXPENSE',
    reversesId: 'instruments',
    reversalReason: 'Cobro repetido',
    accountId: 'a-nt',
    ministryId: 'mi-ala',
  }),
  entry('pastor offering', { accountId: 'a-np' }),
];
const catalog = (id: string, name: string) => ({ id, name, active: false, protected: false });
const { rows } = ledger(funds, entries, {
  ministries: [catalog('mi-ala', 'Alabanzas'), catalog('mi-adm', 'Administración'), catalog('mi-uj', 'Ujieres')],
  lineItems: [catalog('li-aseo', 'Aseo')],
  members: [{ id: 'm-1', name: 'Rincón Ortega', type: 'FAMILY', active: false }],
  accounts,
});

const passing = (filters: LedgerFilters) => filterRows(rows, filters).map((row) => row.concept);

describe('filterRows', () => {
  it('without filters lets the whole book through', () => {
    expect(passing({})).toEqual(entries.map((item) => item.concept));
  });

  it('by account: only its entries, and a transfer between accounts belongs to both', () => {
    expect(passing({ accountId: 'a-ef' })).toEqual(['offering', 'cleaning', 'to building', 'to account']);
    expect(passing({ accountId: 'a-nt' })).toEqual(['tithe', 'instruments', 'undo instruments']);
    expect(passing({ accountId: 'a-np' })).toEqual(['to account', 'pastor offering']);
    expect(passing({ accountId: 'a-old' })).toEqual([]);
  });

  it('by ministry, with the reversal of its expense', () => {
    expect(passing({ ministryId: 'mi-ala' })).toEqual(['instruments', 'undo instruments']);
  });

  it('by line item', () => {
    expect(passing({ lineItemId: 'li-aseo' })).toEqual(['cleaning']);
  });

  it('by member', () => {
    expect(passing({ memberId: 'm-1' })).toEqual(['tithe']);
  });

  it('by state: pending or reconciled', () => {
    expect(passing({ status: 'RECONCILED' })).toEqual(['offering', 'instruments']);
    expect(passing({ status: 'PENDING' })).toEqual(['tithe', 'cleaning', 'to building', 'to account', 'undo instruments', 'pastor offering']);
  });

  it('combines the filters: only what passes all of them', () => {
    expect(passing({ accountId: 'a-nt', status: 'PENDING' })).toEqual(['tithe', 'undo instruments']);
    expect(passing({ ministryId: 'mi-adm', status: 'RECONCILED' })).toEqual([]);
  });

  it('keeps on each line the balance of the whole book', () => {
    expect(filterRows(rows, { memberId: 'm-1' }).map((row) => row.balance)).toEqual([rows[1].balance]);
  });
});

describe('accountNet: what a row moves in the account the book is filtered by', () => {
  const row = (concept: string) => rows.find((candidate) => candidate.concept === concept)!;

  it('is the income or the expense of an entry of that account', () => {
    expect(accountNet(row('offering'), 'a-ef')).toBe(1_000_00n);
    expect(accountNet(row('cleaning'), 'a-ef')).toBe(-1_000_00n);
    expect(accountNet(row('undo instruments'), 'a-nt')).toBe(1_000_00n);
  });

  it('gives a transfer between accounts its sign: out of the origin, into the destination', () => {
    expect(accountNet(row('to account'), 'a-ef')).toBe(-1_000_00n);
    expect(accountNet(row('to account'), 'a-np')).toBe(1_000_00n);
  });

  it('is zero for a transfer between funds, which stays in its account, and for another account', () => {
    expect(accountNet(row('to building'), 'a-ef')).toBe(0n);
    expect(accountNet(row('offering'), 'a-np')).toBe(0n);
  });
});

describe('rowLegs: the sides of a row, each with its sign and its column', () => {
  const sides = (...extra: Entry[]) =>
    ledger(funds, extra, { accounts }).rows.map((row) =>
      rowLegs(row).map((leg) => [leg.fundName, leg.accountName, leg.income, leg.expense, leg.net]),
    );

  it('is one side with the income, the expense and the net of the row for a movement that is not a transfer', () => {
    expect(sides(entry('i'), entry('e', { type: 'EXPENSE' }), entry('o', { type: 'OPENING_BALANCE' }))).toEqual([
      [['Ofrendas', 'Efectivo', 1_000_00n, null, 1_000_00n]],
      [['Ofrendas', 'Efectivo', null, 1_000_00n, -1_000_00n]],
      [['Ofrendas', 'Efectivo', null, null, 1_000_00n]],
    ]);
  });

  it('is an expense out of the origin fund and an income into the destination fund for a transfer to a fund', () => {
    expect(sides(entry('t', { type: 'FUND_TRANSFER', toFundId: 'f-pt' }))).toEqual([
      [
        ['Ofrendas', 'Efectivo', null, 1_000_00n, -1_000_00n],
        ['Protemplo', 'Efectivo', 1_000_00n, null, 1_000_00n],
      ],
    ]);
  });

  it('is an expense out of the origin account and an income into the destination account for a transfer between accounts', () => {
    expect(sides(entry('t', { type: 'ACCOUNT_TRANSFER', toAccountId: 'a-nt' }))).toEqual([
      [
        ['Ofrendas', 'Efectivo', null, 1_000_00n, -1_000_00n],
        ['Ofrendas', 'Nequi del tesorero', 1_000_00n, null, 1_000_00n],
      ],
    ]);
  });

  it('goes back the other way for the reversal of a transfer', () => {
    const reversal = entry('t', { type: 'REVERSAL', reversedType: 'FUND_TRANSFER', toFundId: 'f-pt', reversesId: 'x', reversalReason: 'Error' });
    expect(sides(reversal)).toEqual([
      [
        ['Protemplo', 'Efectivo', null, 1_000_00n, -1_000_00n],
        ['Ofrendas', 'Efectivo', 1_000_00n, null, 1_000_00n],
      ],
    ]);
  });
});

describe('filterOptions', () => {
  it('offers what the book has, by name, even if it was deactivated since, and every account of the church', () => {
    expect(filterOptions(rows, accounts)).toEqual({
      ministries: [
        { id: 'mi-adm', name: 'Administración' },
        { id: 'mi-ala', name: 'Alabanzas' },
      ],
      lineItems: [{ id: 'li-aseo', name: 'Aseo' }],
      members: [{ id: 'm-1', name: 'Rincón Ortega' }],
      accounts: [
        { id: 'a-ef', name: 'Efectivo', active: true },
        { id: 'a-nt', name: 'Nequi del tesorero', active: true },
        { id: 'a-np', name: 'Nequi del pastor', active: true },
        { id: 'a-old', name: 'Cuenta vieja', active: false },
      ],
    });
  });

});

describe('the filters in the address', () => {
  const all: LedgerFilters = {
    ministryId: 'mi-adm',
    lineItemId: 'li-aseo',
    accountId: 'a-np',
    memberId: 'm-1',
    status: 'PENDING',
  };
  const read = (query: string) => offeredFilters(readFilters(new URLSearchParams(query)), filterOptions(rows, accounts));

  it('writes them with words in Spanish and reads them back', () => {
    const query = filtersToQuery(all);
    expect(query).toBe('ministerio=mi-adm&rubro=li-aseo&cuenta=a-np&miembro=m-1&estado=pendiente');
    expect(read(query)).toEqual(all);
    expect(read('cuenta=a-old&estado=conciliado')).toEqual({ accountId: 'a-old', status: 'RECONCILED' });
  });

  it('writes nothing without filters', () => {
    expect(filtersToQuery({})).toBe('');
  });

  it('ignores what the book does not have: another church, an old link with a fund or a typo', () => {
    expect(read('fondo=f-otra&ministerio=x&rubro=x&cuenta=a-otra&miembro=x&estado=anulado&otro=1')).toEqual({});
    expect(read('fondo=f-of')).toEqual({});
  });

  it('are read without the book, and only what the book offers is applied', () => {
    const read = readFilters(new URLSearchParams('miembro=m-borrado&cuenta=a-ef&estado=anulado'));

    expect(read).toEqual({ memberId: 'm-borrado', accountId: 'a-ef' });
    expect(offeredFilters(read, filterOptions(rows, accounts))).toEqual({ accountId: 'a-ef' });
    expect(offeredFilters(all, filterOptions(rows, accounts))).toEqual(all);
  });
});

describe('by date and by kind', () => {
  const dated = ledger(
    funds,
    [
      entry('november tithe', { date: '2026-11-15', incomeClass: 'TITHE', memberId: 'm-1' }),
      entry('december tithe', { date: '2026-12-01', incomeClass: 'TITHE', anonymous: true }),
      entry('december offering', { date: '2026-12-15', incomeClass: 'OFFERING', accountId: 'a-nt' }),
      entry('december expense', { date: '2026-12-16', type: 'EXPENSE', ministryId: 'mi-adm' }),
      entry('opening', { date: '2026-12-01', type: 'OPENING_BALANCE' }),
    ],
    { accounts },
  ).rows;
  const shown = (filters: LedgerFilters) => filterRows(dated, filters).map((row) => row.concept);

  it('by date: both days count, and either side may be left open', () => {
    expect(shown({ from: '2026-12-01', to: '2026-12-15' })).toEqual(['december tithe', 'opening', 'december offering']);
    expect(shown({ from: '2026-12-15' })).toEqual(['december offering', 'december expense']);
    expect(shown({ to: '2026-11-30' })).toEqual(['november tithe']);
  });

  it('by a range with the dates swapped: it does not filter', () => {
    expect(shown({ from: '2026-12-15', to: '2026-12-01' })).toHaveLength(5);
  });

  it('by kind: several at once, and what has no kind stays out', () => {
    expect(shown({ kinds: ['TITHE', 'OFFERING'] })).toEqual(['november tithe', 'december offering']);
    expect(shown({ kinds: ['ANONYMOUS_TITHE'] })).toEqual(['december tithe']);
    expect(shown({ kinds: [] })).toHaveLength(5);
  });

  it('combines the dates and the kind with the other filters', () => {
    const december: LedgerFilters = { from: '2026-12-01', to: '2026-12-31', kinds: ['TITHE', 'ANONYMOUS_TITHE', 'OFFERING', 'EXPENSE'] };

    expect(shown({ ...december, accountId: 'a-ef' })).toEqual(['december tithe', 'december expense']);
    expect(shown({ ...december, ministryId: 'mi-adm' })).toEqual(['december expense']);
    expect(shown({ ...december, memberId: 'm-1' })).toEqual([]);
    expect(shown({ ...december, status: 'RECONCILED' })).toEqual([]);
  });

  it('writes them in the address with the other filters, the kinds in their order, and reads them back', () => {
    const filters: LedgerFilters = { from: '2026-12-01', to: '2026-12-15', kinds: ['EXPENSE', 'TITHE'], status: 'PENDING' };
    const query = filtersToQuery(filters);
    const read = readFilters(new URLSearchParams(query));

    expect(query).toBe('desde=2026-12-01&hasta=2026-12-15&tipo=diezmo%2Cgasto&estado=pendiente');
    expect(read).toEqual({ ...filters, kinds: ['TITHE', 'EXPENSE'] });
    expect(offeredFilters(read, filterOptions(dated, accounts))).toEqual(read);
    expect(filtersToQuery({ kinds: [] })).toBe('');
  });

  it('ignores a date or a kind that does not exist', () => {
    expect(readFilters(new URLSearchParams('desde=2026-02-30&hasta=ayer&tipo=saldo,x'))).toEqual({});
    expect(readFilters(new URLSearchParams('tipo=x,ofrenda'))).toEqual({ kinds: ['OFFERING'] });
  });
});
