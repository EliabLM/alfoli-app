/**
 * The filters of the book (spec #1, story 31). Pure: they say which rows of
 * the ledger pass. A row keeps the balance of the whole book, so filtering
 * never changes a figure.
 */

import type { MoneyAccount } from './accounts';
import type { LedgerRow } from './ledger';
import type { Cents } from './money';

export type EntryStatus = 'PENDING' | 'RECONCILED';

/** A missing filter lets everything through; the ones given must all pass. */
export type LedgerFilters = {
  fundId?: string;
  ministryId?: string;
  lineItemId?: string;
  accountId?: string;
  memberId?: string;
  status?: EntryStatus;
};

/** A transfer belongs to the two funds, or the two accounts, it moves money between. */
export function filterRows(rows: readonly LedgerRow[], filters: LedgerFilters): LedgerRow[] {
  const { fundId, ministryId, lineItemId, accountId, memberId, status } = filters;
  return rows.filter(
    (row) =>
      (!fundId || row.fundId === fundId || row.toFundId === fundId) &&
      (!ministryId || row.ministryId === ministryId) &&
      (!lineItemId || row.lineItemId === lineItemId) &&
      (!accountId || row.accountId === accountId || row.transfer?.toAccountId === accountId) &&
      (!memberId || row.memberId === memberId) &&
      (!status || row.reconciled === (status === 'RECONCILED')),
  );
}

/**
 * What a row moves in one account, with its sign: its income or expense, and a
 * transfer between accounts out of its origin and into its destination. A
 * transfer between funds stays in its account: zero. The book shows it so
 * when it is filtered by that account.
 */
export function accountNet(row: LedgerRow, accountId: string): Cents {
  if (row.transfer) {
    if (!row.transfer.toAccountId) return 0n;
    if (row.transfer.toAccountId === accountId) return row.amount;
    return row.accountId === accountId ? -row.amount : 0n;
  }
  return row.accountId === accountId ? row.net : 0n;
}

export type FilterOption = { id: string; name: string };

export type FilterOptions = {
  funds: FilterOption[];
  ministries: FilterOption[];
  lineItems: FilterOption[];
  members: FilterOption[];
  /** Every account of the church, in the order of the catalog: a deactivated one says so. */
  accounts: (FilterOption & { active: boolean })[];
};

const byName = (items: Map<string, string>): FilterOption[] =>
  [...items].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'es'));

/**
 * What there is to filter by: what appears in the book. A deactivated fund or
 * member keeps its entries, and one without entries would show nothing.
 */
export function filterOptions(rows: readonly LedgerRow[], accounts: readonly MoneyAccount[]): FilterOptions {
  const funds = new Map<string, string>();
  const ministries = new Map<string, string>();
  const lineItems = new Map<string, string>();
  const members = new Map<string, string>();
  for (const row of rows) {
    funds.set(row.fundId, row.fundName);
    if (row.toFundId) funds.set(row.toFundId, row.transfer?.toFundName ?? '');
    if (row.ministryId) ministries.set(row.ministryId, row.ministryName ?? '');
    if (row.lineItemId) lineItems.set(row.lineItemId, row.lineItemName ?? '');
    if (row.memberId) members.set(row.memberId, row.memberName ?? '');
  }
  return {
    funds: byName(funds),
    ministries: byName(ministries),
    lineItems: byName(lineItems),
    members: byName(members),
    accounts: accounts.map(({ id, name, active }) => ({ id, name, active })),
  };
}

/** The words of the address: the user reads and shares it. */
export const STATUS_PARAM: Record<EntryStatus, string> = { PENDING: 'pendiente', RECONCILED: 'conciliado' };

const keyOf = <K extends string>(words: Record<K, string>, word: string | null): K | undefined =>
  (Object.keys(words) as K[]).find((key) => words[key] === word);

/** The query string of the book with these filters, without the `?`; empty with none. */
export function filtersToQuery(filters: LedgerFilters): string {
  const params = new URLSearchParams();
  const add = (name: string, value: string | undefined) => value && params.set(name, value);
  add('fondo', filters.fundId);
  add('ministerio', filters.ministryId);
  add('rubro', filters.lineItemId);
  add('cuenta', filters.accountId);
  add('miembro', filters.memberId);
  add('estado', filters.status && STATUS_PARAM[filters.status]);
  return params.toString();
}

/** Reads the filters of the address; a value the screen cannot offer is as if it were not there. */
export function filtersFromQuery(params: Pick<URLSearchParams, 'get'>, options: FilterOptions): LedgerFilters {
  const known = (items: FilterOption[], name: string) => items.find((item) => item.id === params.get(name))?.id;
  const filters: LedgerFilters = {
    fundId: known(options.funds, 'fondo'),
    ministryId: known(options.ministries, 'ministerio'),
    lineItemId: known(options.lineItems, 'rubro'),
    accountId: known(options.accounts, 'cuenta'),
    memberId: known(options.members, 'miembro'),
    status: keyOf(STATUS_PARAM, params.get('estado')),
  };
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
}
