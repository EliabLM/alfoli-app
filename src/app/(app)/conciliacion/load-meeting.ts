import { getDb } from '@/server/db';
import { getEnabledFlags } from '@/server/page-flags';
import { getReconciliations, type Reconciliations } from '@/server/treasury';

export type Meeting = Omit<Reconciliations, 'closed' | 'incomeDate'>;

export async function loadMeeting(userId: string): Promise<Meeting> {
  const copy = (await getEnabledFlags()).has('offline-mode');
  const { open, canLoadOpening, people, skipped, copy: saved } = await getReconciliations(getDb(), userId, new Date(), { copy });
  return { open, canLoadOpening, people, skipped, ...(saved && { copy: saved }) };
}
