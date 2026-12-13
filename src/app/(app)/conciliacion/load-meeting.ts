import { getDb } from '@/server/db';
import { getReconciliations, type Reconciliations } from '@/server/treasury';

export type Meeting = Omit<Reconciliations, 'closed'>;

export async function loadMeeting(userId: string): Promise<Meeting> {
  const { open, canLoadOpening, people, skipped, incomeDate, titheTotals } = await getReconciliations(getDb(), userId);
  return { open, canLoadOpening, people, skipped, incomeDate, titheTotals };
}
