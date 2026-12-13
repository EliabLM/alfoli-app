import type { MoneyAccount } from './accounts';
import type { Entry, Ledger, LedgerRow } from './ledger';
import { filterOptions, filterRows, offeredFilters, type FilterOptions, type LedgerFilters } from './ledger-filters';
import { pageOf, sizeDownTo, type Page, type PageRequest } from './pagination';
import { rangeSummary, type RangeSummary } from './range-summary';

export function entryPosition({ date, recordedAt, id }: Pick<Entry, 'id' | 'date' | 'recordedAt'>): string {
  return `${date} ${recordedAt.toISOString()} ${id}`;
}

export type LedgerPageRequest = PageRequest & { filters?: LedgerFilters; showing?: string };

export type LedgerPage = Omit<Ledger, 'rows'> & {
  page: Page<LedgerRow>;
  entryCount: number;
  pendingCount: number;
  options: FilterOptions;
  filters: LedgerFilters;
  summary: RangeSummary | null;
};

export function ledgerPage(
  { rows, ...figures }: Ledger,
  entries: readonly Entry[],
  accounts: readonly MoneyAccount[],
  { filters: wanted = {}, after, size, showing }: LedgerPageRequest = {},
): LedgerPage {
  const positions = new Map(entries.map((entry) => [entry.id, entryPosition(entry)]));
  const options = filterOptions(rows, accounts);
  const filters = offeredFilters(wanted, options);
  const shown = filterRows(rows, filters).reverse();
  return {
    ...figures,
    page: pageOf(shown, (row) => positions.get(row.id) ?? '', { after, size: sizeDownTo(shown, showing, size) }),
    entryCount: rows.length,
    pendingCount: rows.filter((row) => !row.reconciled).length,
    options,
    filters,
    summary: rangeSummary(rows, filters),
  };
}
