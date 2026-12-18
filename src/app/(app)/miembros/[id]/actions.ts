'use server';

import type { MemberHistoryPage } from '@/server/treasury';
import type { PagesRequest } from '../../use-pages';

export async function loadMemberHistoryAction(_memberId: string, _request: PagesRequest): Promise<MemberHistoryPage> {
  throw new Error('Not implemented');
}
