import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { dayLabel, localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { listTeam } from '@/server/treasury';
import { invitePastorAction, resendInvitationAction } from './actions';
import { TeamView, type TeamRow } from './team-view';

export const metadata: Metadata = { title: 'Equipo · Alfolí' };

const ROLE_LABEL = { TREASURER: 'Tesorero', PASTOR: 'Pastor' } as const;

/** 'Ana Prueba' → AP; the avatar of a person. */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toLocaleUpperCase('es'))
    .join('');

/** Equipo of the Design: who is in the church and the pending invitations. The treasurer invites; a pastor reads. */
export default async function TeamPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const { people, invitations } = await listTeam(getDb(), current.user.id);

  const rows: TeamRow[] = [
    ...people.map((person) => ({
      key: person.membershipId,
      name: person.name,
      email: person.email,
      initials: initials(person.name),
      role: ROLE_LABEL[person.role],
      isMe: person.userId === current.user.id,
      status: 'Activo' as const,
      since: `${person.role === 'TREASURER' ? 'Desde el' : 'Entró el'} ${dayLabel(localDate(person.since))}`,
      invitationId: null,
    })),
    ...invitations.map((invitation) => ({
      key: invitation.id,
      name: null,
      email: invitation.email,
      initials: '@',
      role: ROLE_LABEL.PASTOR,
      isMe: false,
      status: invitation.status === 'expired' ? ('Venció' as const) : ('Pendiente' as const),
      since:
        invitation.status === 'expired'
          ? `Venció el ${dayLabel(localDate(invitation.expiresAt))}`
          : `Enviada el ${dayLabel(localDate(invitation.createdAt))}`,
      invitationId: invitation.id,
    })),
  ];

  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-40 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <TeamView
        rows={rows}
        canWrite={current.church.role === 'TREASURER'}
        actions={{ invite: invitePastorAction, resend: resendInvitationAction }}
      />
    </main>
  );
}
