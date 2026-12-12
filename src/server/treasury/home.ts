import { home, lastMeetingOf, recentMeetingsOf, type Home } from '@/domain/home';
import { localDate } from '@/domain/time';
import type { Db } from '../db';
import { loadAccounts } from './accounts';
import { inChurchOf } from './context';
import { loadFunds } from './funds';
import { loadEntries } from './ledger';
import { loadOpenings, loadOutflows } from './outflows';
import { loadMinutes, loadReconciliations } from './reconciliations';

export type HomePage = Home & { canWrite: boolean };

export function getHome(db: Db, userId: string, now: Date = new Date()): Promise<HomePage> {
  return inChurchOf(db, userId, async ({ tx, role }) => {
    const reconciliations = await loadReconciliations(tx);
    const last = lastMeetingOf(reconciliations);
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
        lastMinutes: (last && recentMinutes.find(({ id }) => id === last.id)) ?? null,
        recentMinutes,
      }),
    };
  });
}
