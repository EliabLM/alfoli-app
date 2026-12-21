import type { FundLedger } from './fund-ledger';
import { filterFundRows, type FundLedgerFilters } from './fund-ledger-filters';
import type { Entry } from './ledger';
import { entryPosition } from './ledger-page';
import { pageOf, savedBelow, type Page, type PageRequest, type Saved } from './pagination';

export type FundLedgerPageRequest = PageRequest & { filters?: FundLedgerFilters; showing?: string };

export type FundLedgerPage = Omit<FundLedger, 'rows'> & {
  page: Page<FundLedger['rows'][number]>;
  saved?: Saved<FundLedger['rows'][number]>;
  movementCount: number;
  filters: FundLedgerFilters;
};

export function fundLedgerPage(
  { rows, balance, negative }: FundLedger,
  sources: readonly Pick<Entry, 'id' | 'date' | 'recordedAt'>[],
  { filters = {}, after, size, showing }: FundLedgerPageRequest = {},
): FundLedgerPage {
  const positions = new Map(sources.map((source) => [source.id, entryPosition(source)]));
  const shown = filterFundRows(rows, filters);
  const page = pageOf(shown, (row) => positions.get(row.id) ?? '', { after, size });
  const saved = savedBelow(shown, showing, page);
  return {
    balance,
    negative,
    page,
    ...(saved && { saved }),
    movementCount: rows.length,
    filters,
  };
}
