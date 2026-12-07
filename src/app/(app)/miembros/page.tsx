import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { listMembers } from '@/server/treasury';
import { AppHeader } from '../app-header';
import { changeMemberAction, createMemberAction, updateMemberAction } from './actions';
import { MembersView } from './members-view';

export const metadata: Metadata = { title: 'Miembros · Alfolí' };

export default async function MiembrosPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const members = await listMembers(getDb(), current.user.id);

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4 py-6 sm:py-8">
        <MembersView
          members={members}
          canWrite={current.church.role === 'TREASURER'}
          actions={{ create: createMemberAction, update: updateMemberAction, change: changeMemberAction }}
        />
      </main>
    </div>
  );
}
