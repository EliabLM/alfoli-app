import { home, lastMeetingOf, recentMeetingsOf, type Home } from '@/domain/home';
import { localDate } from '@/domain/time';
import type { Db } from '../db';
import { loadAccounts } from './accounts';
import { inChurchOf } from './context';
import { loadFunds } from './funds';
import { loadEntries } from './ledger';
import { loadOpenings, loadOutflows } from './outflows';
import { loadMinutes, loadReconciliations } from './reconciliations';

/** The home page (Inicio) of the user's church; `canWrite` says whether it offers the treasurer's buttons. */
export type HomePage = Home & { canWrite: boolean };

/** The home page of the user's church (spec 181). Treasurer and pastors read it. */
export function getHome(db: Db, userId: string, now: Date = new Date()): Promise<HomePage> {
  return inChurchOf(db, userId, async ({ tx, role }) => {
    const reconciliations = await loadReconciliations(tx);
    const last = lastMeetingOf(reconciliations);
    // The last meeting and the others of the trend: their minutes, read once each.
    const recentMinutes = [];
    for (const { id } of recentMeetingsOf(reconciliations)) {
      const minutes = await loadMinutes(tx, id);
      if (minutes) recentMinutes.push(minutes);
    }
    return {
      canWrite: role === 'TREASURER',
      ...home({
        today: localDate(now),
        funds: await loadFunds(tx),
        entries: await loadEntries(tx),
        reconciliations,
        accounts: await loadAccounts(tx),
        outflows: await loadOutflows(tx),
        openings: await loadOpenings(tx),
        // Its figures are those of its minutes: the same ones the screen of the acta shows.
        lastMinutes: (last && recentMinutes.find(({ id }) => id === last.id)) ?? null,
        recentMinutes,
      }),
    };
  });
}
