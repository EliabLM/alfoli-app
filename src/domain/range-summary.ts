import type { LedgerRow } from './ledger';
import type { LedgerFilters } from './ledger-filters';
import type { Cents } from './money';

export type RangeSummary = { income: Cents; expense: Cents; balances: { before: Cents; after: Cents } | null };

export function rangeSummary(rows: readonly LedgerRow[], filters: LedgerFilters): RangeSummary | null {
  return rows.length && filters.from ? null : null;
}
