import { memberFiltersToQuery, readMemberFilters } from '@/domain/member-filters';
import { getDb } from '@/server/db';
import { getMemberPage } from '@/server/treasury';
import type { PagesRequest } from '../use-pages';
import type { MemberBook } from './items';

export async function loadMembers(userId: string, { query, after, size, showing }: PagesRequest): Promise<MemberBook> {
  const filters = readMemberFilters(new URLSearchParams(query));
  const book = await getMemberPage(getDb(), userId, { filters, after, size, showing });
  return { ...book, query: memberFiltersToQuery(filters) };
}
