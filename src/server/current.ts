import { headers } from 'next/headers';
import { auth } from './auth';
import { findChurchOfUser, type ChurchOfUser } from './churches';
import { getDb } from './db';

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
