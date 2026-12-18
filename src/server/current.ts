import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { mustAcceptPrivacyNotice } from '@/domain/privacy';
import { auth } from './auth';
import { findChurchOfUser, type ChurchOfUser } from './churches';
import { getDb } from './db';
import { acceptedPrivacyVersion } from './privacy';

export type CurrentUser = { id: string; name: string; email: string };

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const { id, name, email } = session.user;
  return { id, name, email };
}

export async function getCurrentChurch(): Promise<{ user: CurrentUser; church: ChurchOfUser | null } | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  return { user, church: await findChurchOfUser(getDb(), user.id) };
}

export async function requireAppAccess(): Promise<{ user: CurrentUser; church: ChurchOfUser | null }> {
  const current = await getCurrentChurch();
  if (!current) redirect('/login');
  const { user, church } = current;
  if (church?.status === 'ACTIVE') {
    const accepted = await acceptedPrivacyVersion(getDb(), church.id, user.id);
    if (mustAcceptPrivacyNotice(church.role, accepted)) redirect('/privacidad');
  }
  return { user, church };
}
