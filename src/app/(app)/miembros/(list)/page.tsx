import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { queryFromPage } from '@/domain/query-filters';
import { requireAppAccess } from '@/server/current';
import { getEnabledFlags } from '@/server/page-flags';
import { changeMemberAction, createMemberAction, loadMembersAction, loadMembersPageAction, updateMemberAction } from '../actions';
import { loadMembers } from '../load-members';
import { printMembersAction } from '../print-action';
import { MembersView } from '../members-view';

export const metadata: Metadata = { title: 'Miembros' };

export default async function MiembrosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const enabled = await getEnabledFlags();
  const book = await loadMembers(current.user.id, { query: queryFromPage(await searchParams) });

  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-40 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <MembersView
        churchName={current.church.name}
        initial={book}
        canWrite={current.church.role === 'TREASURER'}
        authorizationTemplate={!enabled.has('legal-texts')}
        claims={enabled.has('member-claim')}
        downloadable={enabled.has('table-download')}
        print={printMembersAction}
        actions={{ create: createMemberAction, update: updateMemberAction, change: changeMemberAction, load: loadMembersAction, page: loadMembersPageAction }}
      />
    </main>
  );
}
