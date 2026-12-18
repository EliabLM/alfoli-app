import { historyFiltersToQuery, readHistoryFilters } from '@/domain/member-history-filters';
import { getDb } from '@/server/db';
import { getMemberHistory, type MemberHistoryPage } from '@/server/treasury';
import type { PagesRequest } from '../../use-pages';

export async function loadMemberHistory(
  userId: string,
  memberId: string,
  { query, after, size }: PagesRequest,
): Promise<MemberHistoryPage | null> {
  const filters = readHistoryFilters(new URLSearchParams(query));
  const history = await getMemberHistory(getDb(), userId, memberId, { filters, after, size });
  return history && { ...history, query: historyFiltersToQuery(filters) };
}
