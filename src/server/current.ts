import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { mustAcceptPrivacyNotice } from '@/domain/privacy';
import { auth } from './auth';
import { findChurchOfUser, type ChurchOfUser } from './churches';
import { getDb } from './db';
import { acceptedPrivacyVersion } from './privacy';

export type CurrentUser = { id: string; name: string; email: string };

/** The signed-in user of this request, or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const { id, name, email } = session.user;
  return { id, name, email };
}

/** The signed-in user and the church they work in (null if they have none). */
export async function getCurrentChurch(): Promise<{ user: CurrentUser; church: ChurchOfUser | null } | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  return { user, church: await findChurchOfUser(getDb(), user.id) };
}

/**
 * Entry point of every page that uses the app: sends a visitor who is not
 * signed in to the login and a treasurer who has not accepted the privacy
 * notice to /privacidad (spec #1, story 6). Pages never skip it.
 */
export async function requireAppAccess(): Promise<{ user: CurrentUser; church: ChurchOfUser | null }> {
  const current = await getCurrentChurch();
  if (!current) redirect('/login');
  const { user, church } = current;
  if (church) {
    const accepted = await acceptedPrivacyVersion(getDb(), church.id, user.id);
    if (mustAcceptPrivacyNotice(church.role, accepted)) redirect('/privacidad');
  }
  return { user, church };
}
