import { dateRangeQuery, readDateRange } from '@/domain/date-filters';
import { queryOf } from '@/domain/query-filters';
import { getDb } from '@/server/db';
import { listClosedReconciliations } from '@/server/treasury';
import type { PagesRequest } from '../use-pages';
import { toClosedItem, type ClosedBook } from './closed-items';

export async function loadClosed(userId: string, { query, after, size }: PagesRequest): Promise<ClosedBook> {
  const asked = readDateRange(new URLSearchParams(query));
  const { rows, total, nextCursor, revision, filters } = await listClosedReconciliations(getDb(), userId, { filters: asked, after, size });
  return { page: { rows: rows.map(toClosedItem), total, nextCursor }, query: queryOf(dateRangeQuery(asked)), revision, filters };
}
