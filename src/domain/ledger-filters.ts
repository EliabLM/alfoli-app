import type { MoneyAccount } from './accounts';
import type { LedgerRow } from './ledger';
import type { Cents } from './money';

export type EntryStatus = 'PENDING' | 'RECONCILED';

export type LedgerFilters = {
  ministryId?: string;
  lineItemId?: string;
  accountId?: string;
  memberId?: string;
  status?: EntryStatus;
};

export function filterRows(rows: readonly LedgerRow[], filters: LedgerFilters): LedgerRow[] {
  const { ministryId, lineItemId, accountId, memberId, status } = filters;
  return rows.filter(
    (row) =>
      (!ministryId || row.ministryId === ministryId) &&
      (!lineItemId || row.lineItemId === lineItemId) &&
      (!accountId || row.accountId === accountId || row.transfer?.toAccountId === accountId) &&
      (!memberId || row.memberId === memberId) &&
      (!status || row.reconciled === (status === 'RECONCILED')),
  );
}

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
  ministries: FilterOption[];
  lineItems: FilterOption[];
  members: FilterOption[];
  accounts: (FilterOption & { active: boolean })[];
};

const byName = (items: Map<string, string>): FilterOption[] =>
  [...items].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'es'));

export function filterOptions(rows: readonly LedgerRow[], accounts: readonly MoneyAccount[]): FilterOptions {
  const ministries = new Map<string, string>();
  const lineItems = new Map<string, string>();
  const members = new Map<string, string>();
  for (const row of rows) {
    if (row.ministryId) ministries.set(row.ministryId, row.ministryName ?? '');
    if (row.lineItemId) lineItems.set(row.lineItemId, row.lineItemName ?? '');
    if (row.memberId) members.set(row.memberId, row.memberName ?? '');
  }
  return {
    ministries: byName(ministries),
    lineItems: byName(lineItems),
    members: byName(members),
    accounts: accounts.map(({ id, name, active }) => ({ id, name, active })),
  };
}

export const STATUS_PARAM: Record<EntryStatus, string> = { PENDING: 'pendiente', RECONCILED: 'conciliado' };

const keyOf = <K extends string>(words: Record<K, string>, word: string | null): K | undefined =>
  (Object.keys(words) as K[]).find((key) => words[key] === word);

export function filtersToQuery(filters: LedgerFilters): string {
  const params = new URLSearchParams();
  const add = (name: string, value: string | undefined) => value && params.set(name, value);
  add('ministerio', filters.ministryId);
  add('rubro', filters.lineItemId);
  add('cuenta', filters.accountId);
  add('miembro', filters.memberId);
  add('estado', filters.status && STATUS_PARAM[filters.status]);
  return params.toString();
}

export function readFilters(_params: Pick<URLSearchParams, 'get'>): LedgerFilters {
  return {};
}

export function offeredFilters(filters: LedgerFilters, _options: FilterOptions): LedgerFilters {
  return filters;
}

export function filtersFromQuery(params: Pick<URLSearchParams, 'get'>, options: FilterOptions): LedgerFilters {
  const known = (items: FilterOption[], name: string) => items.find((item) => item.id === params.get(name))?.id;
  const filters: LedgerFilters = {
    ministryId: known(options.ministries, 'ministerio'),
    lineItemId: known(options.lineItems, 'rubro'),
    accountId: known(options.accounts, 'cuenta'),
    memberId: known(options.members, 'miembro'),
    status: keyOf(STATUS_PARAM, params.get('estado')),
  };
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
}
