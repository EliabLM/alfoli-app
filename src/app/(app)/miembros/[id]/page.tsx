import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { memberFiltersToQuery, readMemberFilters } from '@/domain/member-filters';
import { queryFromPage } from '@/domain/query-filters';
import { requireAppAccess } from '@/server/current';
import { getEnabledFlags } from '@/server/page-flags';
import { changeMemberAction, createMemberAction, loadMembersAction, updateMemberAction } from '../actions';
import { loadMemberHistoryAction } from './actions';
import { loadMemberHistory } from './load-history';
import { MemberHistoryView } from './member-history-view';

export const metadata: Metadata = { title: 'Historial del miembro' };

export default async function MemberHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const { id } = await params;
  const query = queryFromPage(await searchParams);
  const history = await loadMemberHistory(current.user.id, id, { query });
  if (!history) notFound();
  const backQuery = memberFiltersToQuery(readMemberFilters(new URLSearchParams(query)));

  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-40 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <MemberHistoryView
        history={history}
        backQuery={backQuery}
        canWrite={current.church.role === 'TREASURER'}
        claims={(await getEnabledFlags()).has('member-claim')}
        actions={{ create: createMemberAction, update: updateMemberAction, change: changeMemberAction, load: loadMembersAction, page: loadMemberHistoryAction }}
      />
    </main>
  );
}
