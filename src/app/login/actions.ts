'use server';

import { getCurrentUser } from '@/server/current';
import { withdrawalNoticeOf } from '@/server/church-withdrawal-notice';
import { getDb } from '@/server/db';

export async function withdrawalNoticeAction(): Promise<string | null> {
  const user = await getCurrentUser();
  return user ? withdrawalNoticeOf(getDb(), user.id) : null;
}
