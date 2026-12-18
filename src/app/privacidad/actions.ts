'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { LEGAL_TEXT_TYPES, legalSeenToken, type LegalTextType } from '@/domain/legal-texts';
import { getCurrentChurch } from '@/server/current';
import { getDb } from '@/server/db';
import { LEGAL_SEEN_COOKIE, LEGAL_SEEN_MAX_AGE } from '@/server/legal-seen';
import { acceptLegalTexts } from '@/server/legal-texts';
import { acceptPrivacyNotice } from '@/server/privacy';
import { TreasuryError } from '@/server/treasury';

export async function acceptPrivacyNoticeAction(): Promise<void> {
  const current = await getCurrentChurch();
  if (!current) redirect('/login');
  if (!current.church) redirect('/');
  await acceptPrivacyNotice(getDb(), { churchId: current.church.id, userId: current.user.id });
  redirect('/');
}

export async function acceptLegalTextsAction(marked: LegalTextType[]): Promise<string | null> {
  const current = await getCurrentChurch();
  if (!current) redirect('/login');
  if (!current.church) redirect('/');
  const types = LEGAL_TEXT_TYPES.filter((type) => marked.includes(type));
  try {
    await acceptLegalTexts(getDb(), { churchId: current.church.id, userId: current.user.id, marked: types });
  } catch (error) {
    if (error instanceof TreasuryError) return error.errors.join(' ');
    throw error;
  }
  redirect('/');
}

export async function legalTextsUnderstoodAction(): Promise<void> {
  const current = await getCurrentChurch();
  if (!current) redirect('/login');
  (await cookies()).set(LEGAL_SEEN_COOKIE, legalSeenToken(current.user.id), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: LEGAL_SEEN_MAX_AGE,
  });
  redirect('/');
}
