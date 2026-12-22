'use server';

import type { Unsent } from '@/domain/unsent';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { receiveUnsent, type UnsentAnswer } from '@/server/treasury';
import { unsentFromBrowser } from '@/server/unsent-body';

export async function sendUnsentAction(item: Unsent, owner: string): Promise<UnsentAnswer> {
  const { user } = await requireAppAccess();
  return receiveUnsent(getDb(), user.id, unsentFromBrowser(item), typeof owner === 'string' ? owner : '');
}
