import type { Fund } from './funds';
import type { FundLedgerFilters } from './fund-ledger-filters';
import type { QueryParams } from './query-filters';

export function fundEntryQuery(_fundId: string, _filters: FundLedgerFilters): string {
  return '';
}

export function entryReturnPath(_params: QueryParams, _funds: readonly Pick<Fund, 'id' | 'kind'>[], _entryFundId?: string): string {
  return '';
}
