import { planOpeningBalances, type OpeningBalanceInput } from '@/domain/opening-balance';
import { decimalFromCents } from '@/domain/money';
import type { Db } from '../db';
import { loadAccounts } from './accounts';
import { asTreasurer, orTaken, orThrow } from './context';
import { loadFunds, lockSetAsideFunds } from './funds';
import { entrySnapshot, loadEntries, saveEntry } from './ledger';
import { lockReconciliation } from './reconciliations';

/**
 * Saves the opening balances of the first reconciliation (spec #1, story 19):
 * what each fund held in each account, as pending entries of the book that its
 * closing takes. Saving again corrects them. All of it, with its audit
 * entries, is one transaction; the lock keeps it from slipping into one that
 * is closing.
 */
export function saveOpeningBalances(
  db: Db,
  userId: string,
  input: { reconciliationId: string; date: string; balances: OpeningBalanceInput[] },
): Promise<void> {
  return asTreasurer(db, userId, async (context) => {
    const { tx, log } = context;
    const meeting = await lockReconciliation(tx, input.reconciliationId);
    // None of them is deactivated while its balance changes (issue 225).
    await lockSetAsideFunds(tx, input.balances.map((line) => line.fundId));
    const funds = await loadFunds(tx);
    const plan = orThrow(planOpeningBalances(funds, meeting, await loadEntries(tx), input, await loadAccounts(tx)));

    for (const current of plan.remove) {
      await tx.entry.delete({ where: { id: current.id } });
      await log({ action: 'entry.deleted', entity: 'Entry', entityId: current.id, before: entrySnapshot(current) });
    }
    for (const { current, next } of plan.update) {
      await tx.entry.update({
        where: { id: current.id },
        data: { amount: decimalFromCents(next.amount), date: new Date(`${next.date}T00:00:00Z`) },
      });
      await log({
        action: 'entry.updated',
        entity: 'Entry',
        entityId: current.id,
        before: entrySnapshot(current),
        after: entrySnapshot(next),
      });
    }
    for (const planned of plan.create) {
      await orTaken('Ese saldo ya se guardó: recargue la página.', () => saveEntry(context, userId, planned));
    }
  });
}
