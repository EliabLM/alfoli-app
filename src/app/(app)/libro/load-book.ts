import { filtersToQuery, readFilters } from '@/domain/ledger-filters';
import { getDb } from '@/server/db';
import { getEnabledFlags } from '@/server/page-flags';
import { getLedgerPage, type BookPage } from '@/server/treasury';
import type { PagesRequest } from '../use-pages';

export type LedgerBook = BookPage & { query: string };

export async function loadBook(userId: string, { query, after, size, showing }: PagesRequest): Promise<LedgerBook> {
  const filters = readFilters(new URLSearchParams(query));
  const copy = (await getEnabledFlags()).has('offline-mode');
  const book = await getLedgerPage(getDb(), userId, { filters, after, size, showing, copy });
  return { ...book, query: filtersToQuery(filters) };
}
