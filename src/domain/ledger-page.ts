import type { MoneyAccount } from './accounts';
import type { Entry, Ledger, LedgerRow } from './ledger';
import { filterOptions, filterRows, offeredFilters, type FilterOptions, type LedgerFilters } from './ledger-filters';
import { pageOf, savedBelow, type Page, type PageRequest, type Saved } from './pagination';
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

export function ledgerPage(book: Ledger, entries: readonly Entry[], accounts: readonly MoneyAccount[], request: LedgerPageRequest = {}): LedgerPage {
  const positions = new Map(entries.map((entry) => [entry.id, entryPosition(entry)]));
  return ledgerPageAt(book, (id) => positions.get(id) ?? '', accounts, request);
}

export function ledgerPageAt(
  { rows, ...figures }: Ledger,
  positionOf: (id: string) => string,
  accounts: readonly MoneyAccount[],
  { filters: wanted = {}, after, size, showing }: LedgerPageRequest = {},
): LedgerPage {
  const selection = ledgerSelection(rows, accounts, wanted);
  const { options, filters } = selection;
  const shown = selection.rows.reverse();
  const page = pageOf(shown, (row) => positionOf(row.id), { after, size });
  const saved = savedBelow(shown, showing, page);
  return {
    ...figures,
    page,
    ...(saved && { saved }),
    entryCount: rows.length,
    pendingCount: rows.filter((row) => !row.reconciled).length,
    options,
    filters,
    summary: rangeSummary(rows, filters),
  };
}
