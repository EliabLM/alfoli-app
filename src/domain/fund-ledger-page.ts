import type { FundLedger } from './fund-ledger';
import type { FundLedgerFilters } from './fund-ledger-filters';
import type { Entry } from './ledger';
import type { Page, PageRequest } from './pagination';

export type FundLedgerPageRequest = PageRequest & { filters?: FundLedgerFilters; showing?: string };

export type FundLedgerPage = Omit<FundLedger, 'rows'> & {
  page: Page<FundLedger['rows'][number]>;
  movementCount: number;
  filters: FundLedgerFilters;
};

export function fundLedgerPage(
  { balance, negative }: FundLedger,
  _sources: readonly Pick<Entry, 'id' | 'date' | 'recordedAt'>[],
  _request: FundLedgerPageRequest = {},
): FundLedgerPage {
  return { balance, negative, page: { rows: [], total: 0, nextCursor: null }, movementCount: 0, filters: {} };
}
