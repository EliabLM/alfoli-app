import { home, type Home } from '@/domain/home';
import { localDate } from '@/domain/time';
import type { Db } from '../db';
import { inChurchOf } from './context';
import { loadFunds } from './funds';
import { loadEntries } from './ledger';
import { loadReconciliations } from './reconciliations';

/** The home page (Inicio) of the user's church; `canWrite` says whether it offers the treasurer's buttons. */
export type HomePage = Home & { canWrite: boolean };

/** The home page of the user's church (spec 181). Treasurer and pastors read it. */
export function getHome(db: Db, userId: string, now: Date = new Date()): Promise<HomePage> {
  return inChurchOf(db, userId, async ({ tx, role }) => ({
    canWrite: role === 'TREASURER',
    ...home({
      today: localDate(now),
      funds: await loadFunds(tx),
      entries: await loadEntries(tx),
      reconciliations: await loadReconciliations(tx),
      lastMinutes: null,
    }),
  }));
}
