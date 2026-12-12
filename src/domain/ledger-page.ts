import type { Entry, Ledger, LedgerRow } from './ledger';
import { pageOf, type Page, type PageRequest } from './pagination';

export function entryPosition({ date, recordedAt, id }: Pick<Entry, 'id' | 'date' | 'recordedAt'>): string {
  return `${date} ${recordedAt.toISOString()} ${id}`;
}

export type LedgerPage = Omit<Ledger, 'rows'> & {
  page: Page<LedgerRow>;
  entryCount: number;
  pendingCount: number;
};

export function ledgerPage({ rows, ...figures }: Ledger, entries: readonly Entry[], request: PageRequest = {}): LedgerPage {
  const positions = new Map(entries.map((entry) => [entry.id, entryPosition(entry)]));
  return {
    ...figures,
    page: pageOf([...rows].reverse(), (row) => positions.get(row.id) ?? '', request),
    entryCount: rows.length,
    pendingCount: rows.filter((row) => !row.reconciled).length,
  };
}
