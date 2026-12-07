import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { listMemberSummaries } from '@/server/treasury';
import { changeMemberAction, createMemberAction, loadMembersAction, updateMemberAction } from './actions';
import { MembersView } from './members-view';

export const metadata: Metadata = { title: 'Miembros · Alfolí' };

/** Miembros of the Design: the treasurer adds and edits; a pastor only reads. */
export default async function MiembrosPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const members = await listMemberSummaries(getDb(), current.user.id);

  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-40 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <MembersView
        churchName={current.church.name}
        members={members}
        canWrite={current.church.role === 'TREASURER'}
        actions={{ create: createMemberAction, update: updateMemberAction, change: changeMemberAction, load: loadMembersAction }}
      />
    </main>
  );
}
