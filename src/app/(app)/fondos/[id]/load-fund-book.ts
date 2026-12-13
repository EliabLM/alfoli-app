import { fundFiltersToQuery, readFundFilters } from '@/domain/fund-ledger-filters';
import type { FundLedgerPage } from '@/domain/fund-ledger-page';
import { getDb } from '@/server/db';
import { getFundLedgerPage, type FundBookPage } from '@/server/treasury';
import type { PagesRequest } from '../../use-pages';

export type FundBook = FundLedgerPage & { query: string; revision: number };

export async function loadFundBook(
  userId: string,
  fundId: string,
  { query, after, size, showing }: PagesRequest,
): Promise<(FundBookPage & { query: string }) | null> {
  const filters = readFundFilters(new URLSearchParams(query));
  const book = await getFundLedgerPage(getDb(), userId, fundId, { filters, after, size, showing });
  return book && { ...book, query: fundFiltersToQuery(filters) };
}
