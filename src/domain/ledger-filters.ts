import type { MoneyAccount } from './accounts';
import type { LedgerRow } from './ledger';
import type { Cents } from './money';
import { offered, onlySet, queryOf, wordFrom, type QueryParams } from './query-filters';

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

export function filtersToQuery(filters: LedgerFilters): string {
  return queryOf({
    ministerio: filters.ministryId,
    rubro: filters.lineItemId,
    cuenta: filters.accountId,
    miembro: filters.memberId,
    estado: filters.status && STATUS_PARAM[filters.status],
  });
}

export function readFilters(params: QueryParams): LedgerFilters {
  const id = (name: string) => params.get(name) ?? undefined;
  return onlySet({
    ministryId: id('ministerio'),
    lineItemId: id('rubro'),
    accountId: id('cuenta'),
    memberId: id('miembro'),
    status: wordFrom(params, 'estado', STATUS_PARAM),
  });
}

export function offeredFilters(filters: LedgerFilters, options: FilterOptions): LedgerFilters {
  return onlySet({
    ministryId: offered(options.ministries, filters.ministryId),
    lineItemId: offered(options.lineItems, filters.lineItemId),
    accountId: offered(options.accounts, filters.accountId),
    memberId: offered(options.members, filters.memberId),
    status: filters.status,
  });
}

export function filtersFromQuery(params: QueryParams, options: FilterOptions): LedgerFilters {
  return offeredFilters(readFilters(params), options);
}
