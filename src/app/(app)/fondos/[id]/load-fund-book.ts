import { fundFiltersToQuery, readFundFilters } from '@/domain/fund-ledger-filters';
import type { FundLedgerPage } from '@/domain/fund-ledger-page';
import type { FundLedgerCopy } from '@/domain/saved-copy';
import { getDb } from '@/server/db';
import { getEnabledFlags } from '@/server/page-flags';
import { getFundLedgerPage, type FundBookPage } from '@/server/treasury';
import type { PagesRequest } from '../../use-pages';

export type FundBook = FundLedgerPage & { query: string; revision: number; copy?: FundLedgerCopy };

export async function loadFundBook(
  userId: string,
  fundId: string,
  { query, after, size, showing }: PagesRequest,
): Promise<(FundBookPage & { query: string }) | null> {
  const filters = readFundFilters(new URLSearchParams(query));
  const copy = (await getEnabledFlags()).has('offline-mode');
  const book = await getFundLedgerPage(getDb(), userId, fundId, { filters, after, size, showing, copy });
  return book && { ...book, query: fundFiltersToQuery(filters) };
}
