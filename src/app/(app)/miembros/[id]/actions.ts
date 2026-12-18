'use server';

import { notFound } from 'next/navigation';
import { requireAppAccess } from '@/server/current';
import type { MemberHistoryPage } from '@/server/treasury';
import type { PagesRequest } from '../../use-pages';
import { loadMemberHistory } from './load-history';

export async function loadMemberHistoryAction(memberId: string, request: PagesRequest): Promise<MemberHistoryPage> {
  const { user } = await requireAppAccess();
  const history = await loadMemberHistory(user.id, memberId, request);
  if (!history) notFound();
  return history;
}
