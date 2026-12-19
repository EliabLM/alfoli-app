import type { MoneyAccount } from './accounts';
import { activeRange, dateRangeQuery, readDateRange, type DateRange } from './date-filters';
import { ENTRY_KINDS, entryKind, type EntryKind } from './entry-kinds';
import type { LedgerRow } from './ledger';
import type { Cents } from './money';
import { offered, onlySet, queryOf, wordFrom, type QueryParams } from './query-filters';

export type EntryStatus = 'PENDING' | 'RECONCILED';

export type LedgerFilters = DateRange & {
  kinds?: EntryKind[];
  ministryId?: string;
  lineItemId?: string;
  accountId?: string;
  memberId?: string;
  status?: EntryStatus;
};

export function filterRows(rows: readonly LedgerRow[], filters: LedgerFilters): LedgerRow[] {
  const { kinds, ministryId, lineItemId, accountId, memberId, status } = filters;
  const { from, to } = activeRange(filters);
  const ofKind = (row: LedgerRow) => !kinds?.length || kinds.some((kind) => kind === entryKind(row));
  return rows.filter(
    (row) =>
      (!from || row.date >= from) &&
      (!to || row.date <= to) &&
      ofKind(row) &&
      (!ministryId || row.ministryId === ministryId) &&
      (!lineItemId || row.lineItemId === lineItemId) &&
      (!accountId || row.accountId === accountId || row.transfer?.toAccountId === accountId) &&
      (!memberId || row.memberId === memberId) &&
      (!status || row.reconciled === (status === 'RECONCILED')),
  );
}

export type RowLeg = {
  fundId: string;
  fundName: string;
  accountId: string;
  accountName: string;
  income: Cents | null;
  expense: Cents | null;
  net: Cents;
};

function leg(fundId: string, fundName: string, accountId: string, accountName: string, net: Cents): RowLeg {
  return {
    fundId,
    fundName,
    accountId,
    accountName,
    income: net > 0n ? net : null,
    expense: net < 0n ? -net : null,
    net,
  };
}

export function rowLegs(row: LedgerRow): RowLeg[] {
  if (!row.transfer) {
    return [{ fundId: row.fundId, fundName: row.fundName, accountId: row.accountId, accountName: row.accountName, income: row.income, expense: row.expense, net: row.net }];
  }
  const { toAccountId, toAccountName, toFundName } = row.transfer;
  const out = leg(row.fundId, row.fundName, row.accountId, row.accountName, -row.amount);
  if (toAccountId) return [out, leg(row.fundId, row.fundName, toAccountId, toAccountName ?? '', row.amount)];
  return [out, leg(row.toFundId ?? row.fundId, toFundName ?? row.fundName, row.accountId, row.accountName, row.amount)];
}

export function accountNet(row: LedgerRow, accountId: string): Cents {
  return rowLegs(row).reduce((sum, side) => (side.accountId === accountId ? sum + side.net : sum), 0n);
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
    ...dateRangeQuery(filters),
    tipo: ENTRY_KINDS.filter((kind) => filters.kinds?.includes(kind.id))
      .map((kind) => kind.word)
      .join(','),
    ministerio: filters.ministryId,
    rubro: filters.lineItemId,
    cuenta: filters.accountId,
    miembro: filters.memberId,
    estado: filters.status && STATUS_PARAM[filters.status],
  });
}

export function readFilters(params: QueryParams): LedgerFilters {
  const id = (name: string) => params.get(name) ?? undefined;
  const words = params.get('tipo')?.split(',') ?? [];
  const kinds = ENTRY_KINDS.filter((kind) => words.includes(kind.word)).map((kind) => kind.id);
  return onlySet({
    ...readDateRange(params),
    kinds: kinds.length ? kinds : undefined,
    ministryId: id('ministerio'),
    lineItemId: id('rubro'),
    accountId: id('cuenta'),
    memberId: id('miembro'),
    status: wordFrom(params, 'estado', STATUS_PARAM),
  });
}

export function offeredFilters(filters: LedgerFilters, options: FilterOptions): LedgerFilters {
  return onlySet({
    from: filters.from,
    to: filters.to,
    kinds: filters.kinds,
    ministryId: offered(options.ministries, filters.ministryId),
    lineItemId: offered(options.lineItems, filters.lineItemId),
    accountId: offered(options.accounts, filters.accountId),
    memberId: offered(options.members, filters.memberId),
    status: filters.status,
  });
}
