import type { DateRange } from './date-filters';
import type { FundLedgerRow } from './fund-ledger';
import type { QueryParams } from './query-filters';

export type FundSide = 'IN' | 'OUT';

export type FundLedgerFilters = DateRange & { sides?: FundSide[] };

export function fundSide(_row: FundLedgerRow): FundSide {
  return 'IN';
}

export function filterFundRows(_rows: readonly FundLedgerRow[], _filters: FundLedgerFilters): FundLedgerRow[] {
  return [];
}

export function fundFiltersToQuery(_filters: FundLedgerFilters): string {
  return '';
}

export function readFundFilters(_params: QueryParams): FundLedgerFilters {
  return {};
}
