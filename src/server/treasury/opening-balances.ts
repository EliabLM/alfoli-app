import { planOpeningBalances, type OpeningBalanceInput } from '@/domain/opening-balance';
import { decimalFromCents } from '@/domain/money';
import type { Db } from '../db';
import { loadAccounts, shareAccounts } from './accounts';
import { asTreasurer, orTaken, orThrow } from './context';
import { loadFunds, lockSetAsideFunds } from './funds';
import { entrySnapshot, loadEntries, saveEntry } from './ledger';
import { lockReconciliation } from './reconciliations';

export function saveOpeningBalances(
  db: Db,
  userId: string,
  input: { reconciliationId: string; date: string; balances: OpeningBalanceInput[] },
): Promise<void> {
  return asTreasurer(db, userId, async (context) => {
    const { tx, log } = context;
    const meeting = await lockReconciliation(tx, input.reconciliationId);
    await lockSetAsideFunds(tx, input.balances.map((line) => line.fundId));
    await shareAccounts(tx, input.balances.map((line) => line.accountId));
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
