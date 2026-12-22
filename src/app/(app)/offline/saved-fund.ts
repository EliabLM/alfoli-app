import { fundFiltersToQuery, readFundFilters } from '@/domain/fund-ledger-filters';
import type { Outflow } from '@/domain/fund-ledger';
import { savedFundLedgerPage } from '@/domain/saved-copy';
import { fundBookWithUnsent } from '@/domain/unsent';
import type { FundBook } from '../fondos/[id]/load-fund-book';
import type { PagesRequest } from '../use-pages';
import { readSavedCopy, type SavedFund } from './saved-copy-store';

export const NO_SAVED_FUND = 'Este dispositivo no guardó el libro de este fondo.';

export function savedFundBook(saved: SavedFund, outflows: readonly Outflow[], { query, after, size, showing }: PagesRequest): FundBook {
  const filters = readFundFilters(new URLSearchParams(query));
  const copy = fundBookWithUnsent(saved.copy, outflows);
  return { ...savedFundLedgerPage(copy, { filters, after, size, showing }), query: fundFiltersToQuery(filters), revision: copy.revision };
}

export async function loadSavedFund(fundId: string, outflows: readonly Outflow[], request: PagesRequest): Promise<FundBook> {
  const saved = (await readSavedCopy())?.funds?.[fundId];
  if (!saved) throw new Error(NO_SAVED_FUND);
  return savedFundBook(saved, outflows, request);
}
