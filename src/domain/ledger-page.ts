import type { Entry, Ledger, LedgerRow } from './ledger';
import type { Page } from './pagination';

export function entryPosition({ date, recordedAt, id }: Pick<Entry, 'id' | 'date' | 'recordedAt'>): string {
  return `${date} ${recordedAt.toISOString()} ${id}`;
}

export type LedgerPage = Omit<Ledger, 'rows'> & {
  page: Page<LedgerRow>;
  entryCount: number;
  pendingCount: number;
};

export function ledgerPage({ rows: _rows, ...figures }: Ledger, _entries: readonly Entry[]): LedgerPage {
  return { ...figures, page: { rows: [], total: 0, nextCursor: null }, entryCount: 0, pendingCount: 0 };
}
