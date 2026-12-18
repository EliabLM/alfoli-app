import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { memberFiltersToQuery, readMemberFilters } from '@/domain/member-filters';
import { queryFromPage } from '@/domain/query-filters';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getMemberHistory } from '@/server/treasury';
import { changeMemberAction, createMemberAction, loadMembersAction, updateMemberAction } from '../actions';
import { loadMemberHistoryAction } from './actions';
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
  const history = await getMemberHistory(getDb(), current.user.id, id);
  if (!history) notFound();
  const backQuery = memberFiltersToQuery(readMemberFilters(new URLSearchParams(queryFromPage(await searchParams))));

  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-40 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <MemberHistoryView
        history={history}
        backQuery={backQuery}
        canWrite={current.church.role === 'TREASURER'}
        actions={{ create: createMemberAction, update: updateMemberAction, change: changeMemberAction, load: loadMembersAction, page: loadMemberHistoryAction }}
      />
    </main>
  );
}
