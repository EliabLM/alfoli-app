import { describe, expect, it } from 'vitest';
import type { Fund } from './funds';
import { ledger, type Entry } from './ledger';
import { filterRows, type LedgerFilters } from './ledger-filters';

const fund = (id: string, name: string): Fund => ({ id, name, kind: 'REGULAR', active: true, restricted: false });
const funds = [fund('f-of', 'Ofrendas'), fund('f-di', 'Diezmos'), fund('f-pt', 'Protemplo')];

let recorded = 0;
const entry = (id: string, extra: Partial<Entry> = {}): Entry => ({
  id,
  type: 'INCOME',
  date: '2026-12-06',
  concept: id,
  amount: 1_000_00n,
  fundId: 'f-of',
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
  entry('tithe', { fundId: 'f-di', channel: 'TRANSFER', memberId: 'm-1' }),
  entry('cleaning', { type: 'EXPENSE', ministryId: 'mi-adm', lineItemId: 'li-aseo' }),
  entry('instruments', { type: 'EXPENSE', channel: 'TRANSFER', ministryId: 'mi-ala', reconciliationId: 'r-1' }),
  entry('to building', { type: 'FUND_TRANSFER', toFundId: 'f-pt' }),
  entry('to account', { type: 'CHANNEL_TRANSFER', fundId: 'f-pt', toChannel: 'TRANSFER' }),
  entry('undo instruments', {
    type: 'REVERSAL',
    reversedType: 'EXPENSE',
    reversesId: 'instruments',
    reversalReason: 'Cobro repetido',
    channel: 'TRANSFER',
    ministryId: 'mi-ala',
  }),
];
const { rows } = ledger(funds, entries);

const passing = (filters: LedgerFilters) => filterRows(rows, filters).map((row) => row.concept);

describe('filterRows', () => {
  it('without filters lets the whole book through', () => {
    expect(passing({})).toEqual(entries.map((item) => item.concept));
  });

  it('by fund: a transfer between funds belongs to the origin and to the destination', () => {
    expect(passing({ fundId: 'f-di' })).toEqual(['tithe']);
    expect(passing({ fundId: 'f-pt' })).toEqual(['to building', 'to account']);
    expect(passing({ fundId: 'f-of' })).toEqual(['offering', 'cleaning', 'instruments', 'to building', 'undo instruments']);
  });

  it('by channel: a transfer between channels belongs to both', () => {
    expect(passing({ channel: 'CASH' })).toEqual(['offering', 'cleaning', 'to building', 'to account']);
    expect(passing({ channel: 'TRANSFER' })).toEqual(['tithe', 'instruments', 'to account', 'undo instruments']);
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
    expect(passing({ status: 'PENDING' })).toEqual(['tithe', 'cleaning', 'to building', 'to account', 'undo instruments']);
  });

  it('combines the filters: only what passes all of them', () => {
    expect(passing({ fundId: 'f-of', channel: 'TRANSFER', status: 'PENDING' })).toEqual(['undo instruments']);
    expect(passing({ ministryId: 'mi-adm', status: 'RECONCILED' })).toEqual([]);
  });

  it('keeps on each line the balance of the whole book', () => {
    expect(filterRows(rows, { fundId: 'f-di' }).map((row) => row.balance)).toEqual([rows[1].balance]);
  });
});
