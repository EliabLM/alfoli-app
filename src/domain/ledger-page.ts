import type { Entry, Ledger, LedgerRow } from './ledger';
import { filterRows, type LedgerFilters } from './ledger-filters';
import { pageOf, type Page, type PageRequest } from './pagination';

export function entryPosition({ date, recordedAt, id }: Pick<Entry, 'id' | 'date' | 'recordedAt'>): string {
  return `${date} ${recordedAt.toISOString()} ${id}`;
}

export type LedgerPageRequest = PageRequest & { filters?: LedgerFilters };

export type LedgerPage = Omit<Ledger, 'rows'> & {
  page: Page<LedgerRow>;
  entryCount: number;
  pendingCount: number;
};

export function ledgerPage({ rows, ...figures }: Ledger, entries: readonly Entry[], { filters = {}, ...request }: LedgerPageRequest = {}): LedgerPage {
  const positions = new Map(entries.map((entry) => [entry.id, entryPosition(entry)]));
  return {
    ...figures,
    page: pageOf(filterRows(rows, filters).reverse(), (row) => positions.get(row.id) ?? '', request),
    entryCount: rows.length,
    pendingCount: rows.filter((row) => !row.reconciled).length,
  };
}
