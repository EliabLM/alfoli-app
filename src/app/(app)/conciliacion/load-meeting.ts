import { getDb } from '@/server/db';
import { getReconciliations, type Reconciliations } from '@/server/treasury';

export type Meeting = Omit<Reconciliations, 'closed' | 'incomeDate'>;

export async function loadMeeting(userId: string): Promise<Meeting> {
  const { open, canLoadOpening, people, skipped } = await getReconciliations(getDb(), userId);
  return { open, canLoadOpening, people, skipped };
}
