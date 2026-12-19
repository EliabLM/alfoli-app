import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { mustVisitLegalTexts } from '@/domain/legal-texts';
import { mustAcceptPrivacyNotice } from '@/domain/privacy';
import { auth } from './auth';
import { findChurchOfUser, type ChurchOfUser } from './churches';
import { getDb } from './db';
import { flags } from './flags';
import { LEGAL_SEEN_COOKIE } from './legal-seen';
import { acceptedLegalTexts } from './legal-texts';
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

export type AppAccess =
  | { ok: true; user: CurrentUser; church: ChurchOfUser | null }
  | { ok: false; redirectTo: '/login' | '/privacidad' };

export async function appAccess(): Promise<AppAccess> {
  const current = await getCurrentChurch();
  if (!current) return { ok: false, redirectTo: '/login' };
  const { user, church } = current;
  if (church?.status === 'ACTIVE') {
    if ((await flags.enabledFor(getDb(), church.id)).has('legal-texts')) {
      const accepted = await acceptedLegalTexts(getDb(), church.id, user.id);
      const seenToken = (await cookies()).get(LEGAL_SEEN_COOKIE)?.value ?? null;
      if (mustVisitLegalTexts({ role: church.role, accepted, seenToken, userId: user.id })) return { ok: false, redirectTo: '/privacidad' };
    } else {
      const accepted = await acceptedPrivacyVersion(getDb(), church.id, user.id);
      if (mustAcceptPrivacyNotice(church.role, accepted)) return { ok: false, redirectTo: '/privacidad' };
    }
  }
  return { ok: true, user, church };
}

export async function requireAppAccess(): Promise<{ user: CurrentUser; church: ChurchOfUser | null }> {
  const access = await appAccess();
  if (!access.ok) redirect(access.redirectTo);
  return { user: access.user, church: access.church };
}
