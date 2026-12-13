import { getDb } from '@/server/db';
import { getMemberPage } from '@/server/treasury';
import type { PagesRequest } from '../use-pages';
import type { MemberBook } from './items';

export async function loadMembers(userId: string, { query }: PagesRequest): Promise<MemberBook> {
  return { ...(await getMemberPage(getDb(), userId)), query };
}
