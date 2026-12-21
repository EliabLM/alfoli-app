import type { MoneyAccount } from './accounts';
import type { Entry, Ledger, LedgerRow } from './ledger';
import { filterOptions, filterRows, offeredFilters, type FilterOptions, type LedgerFilters } from './ledger-filters';
import { pageOf, type Page, type PageRequest, type Saved } from './pagination';
import { rangeSummary, type RangeSummary } from './range-summary';

export function entryPosition({ date, recordedAt, id }: Pick<Entry, 'id' | 'date' | 'recordedAt'>): string {
  return `${date} ${recordedAt.toISOString()} ${id}`;
}

export type LedgerPageRequest = PageRequest & { filters?: LedgerFilters; showing?: string };

export type LedgerPage = Omit<Ledger, 'rows'> & {
  page: Page<LedgerRow>;
  saved?: Saved<LedgerRow>;
  entryCount: number;
  pendingCount: number;
  options: FilterOptions;
  filters: LedgerFilters;
  summary: RangeSummary | null;
};

export type LedgerSelection = { rows: LedgerRow[]; filters: LedgerFilters; options: FilterOptions };

export function ledgerSelection(rows: readonly LedgerRow[], accounts: readonly MoneyAccount[], wanted: LedgerFilters): LedgerSelection {
  const options = filterOptions(rows, accounts);
  const filters = offeredFilters(wanted, options);
  return { rows: filterRows(rows, filters), filters, options };
}

export function ledgerPage(
  { rows, ...figures }: Ledger,
  entries: readonly Entry[],
  accounts: readonly MoneyAccount[],
  { filters: wanted = {}, after, size, showing }: LedgerPageRequest = {},
): LedgerPage {
  const positions = new Map(entries.map((entry) => [entry.id, entryPosition(entry)]));
  const selection = ledgerSelection(rows, accounts, wanted);
  const { options, filters } = selection;
  const shown = selection.rows.reverse();
  const page = pageOf(shown, (row) => positions.get(row.id) ?? '', { after, size });
  const position = showing ? shown.findIndex((row) => row.id === showing) : -1;
  return {
    ...figures,
    page,
    ...(position >= page.rows.length && { saved: { row: shown[position], position } }),
    entryCount: rows.length,
    pendingCount: rows.filter((row) => !row.reconciled).length,
    options,
    filters,
    summary: rangeSummary(rows, filters),
  };
}
