'use server';

import { redirect } from 'next/navigation';
import { getCurrentChurch } from '@/server/current';
import { getDb } from '@/server/db';
import { acceptPrivacyNotice } from '@/server/privacy';

/** The treasurer accepts the privacy notice; then goes to the app. */
export async function acceptPrivacyNoticeAction(): Promise<void> {
  const current = await getCurrentChurch();
  if (!current) redirect('/login');
  if (!current.church) redirect('/');
  await acceptPrivacyNotice(getDb(), { churchId: current.church.id, userId: current.user.id });
  redirect('/');
}
