import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { ledger, type Entry } from './ledger';
import {
  accountNet,
  filterOptions,
  filterRows,
  filtersFromQuery,
  filtersToQuery,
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
  channel: 'CASH',
  toFundId: null,
  toChannel: null,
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
  entry('tithe', { fundId: 'f-di', accountId: 'a-nt', channel: 'TRANSFER', memberId: 'm-1' }),
  entry('cleaning', { type: 'EXPENSE', ministryId: 'mi-adm', lineItemId: 'li-aseo' }),
  entry('instruments', { type: 'EXPENSE', accountId: 'a-nt', channel: 'TRANSFER', ministryId: 'mi-ala', reconciliationId: 'r-1' }),
  entry('to building', { type: 'FUND_TRANSFER', toFundId: 'f-pt' }),
  entry('to account', { type: 'CHANNEL_TRANSFER', fundId: 'f-pt', toAccountId: 'a-np', toChannel: 'TRANSFER' }),
  entry('undo instruments', {
    type: 'REVERSAL',
    reversedType: 'EXPENSE',
    reversesId: 'instruments',
    reversalReason: 'Cobro repetido',
    accountId: 'a-nt',
    channel: 'TRANSFER',
    ministryId: 'mi-ala',
  }),
  entry('pastor offering', { accountId: 'a-np', channel: 'TRANSFER' }),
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

  it('by fund: a transfer between funds belongs to the origin and to the destination', () => {
    expect(passing({ fundId: 'f-di' })).toEqual(['tithe']);
    expect(passing({ fundId: 'f-pt' })).toEqual(['to building', 'to account']);
    expect(passing({ fundId: 'f-of' })).toEqual(['offering', 'cleaning', 'instruments', 'to building', 'undo instruments', 'pastor offering']);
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
    expect(passing({ fundId: 'f-of', accountId: 'a-nt', status: 'PENDING' })).toEqual(['undo instruments']);
    expect(passing({ ministryId: 'mi-adm', status: 'RECONCILED' })).toEqual([]);
  });

  it('keeps on each line the balance of the whole book', () => {
    expect(filterRows(rows, { fundId: 'f-di' }).map((row) => row.balance)).toEqual([rows[1].balance]);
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

describe('filterOptions', () => {
  it('offers what the book has, by name, even if it was deactivated since, and every account of the church', () => {
    expect(filterOptions(rows, accounts)).toEqual({
      funds: [
        { id: 'f-di', name: 'Diezmos' },
        { id: 'f-of', name: 'Ofrendas' },
        { id: 'f-pt', name: 'Protemplo' },
      ],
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

  it('offers a fund that only received a transfer', () => {
    const moved = ledger(funds, [entry('move', { type: 'FUND_TRANSFER', toFundId: 'f-pt' })]).rows;
    expect(filterOptions(moved, accounts).funds.map((item) => item.name)).toEqual(['Ofrendas', 'Protemplo']);
  });
});

describe('the filters in the address', () => {
  const all: LedgerFilters = {
    fundId: 'f-of',
    ministryId: 'mi-adm',
    lineItemId: 'li-aseo',
    accountId: 'a-np',
    memberId: 'm-1',
    status: 'PENDING',
  };
  const read = (query: string) => filtersFromQuery(new URLSearchParams(query), filterOptions(rows, accounts));

  it('writes them with words in Spanish and reads them back', () => {
    const query = filtersToQuery(all);
    expect(query).toBe('fondo=f-of&ministerio=mi-adm&rubro=li-aseo&cuenta=a-np&miembro=m-1&estado=pendiente');
    expect(read(query)).toEqual(all);
    expect(read('cuenta=a-old&estado=conciliado')).toEqual({ accountId: 'a-old', status: 'RECONCILED' });
  });

  it('writes nothing without filters', () => {
    expect(filtersToQuery({})).toBe('');
  });

  it('ignores what the book does not have: another church, an old link or a typo', () => {
    expect(read('fondo=f-otra&ministerio=x&rubro=x&cuenta=a-otra&medio=efectivo&miembro=x&estado=anulado&otro=1')).toEqual({});
  });
});
