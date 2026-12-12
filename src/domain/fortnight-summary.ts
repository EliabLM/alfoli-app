import type { Fund } from './funds';
import { bookAmount, incomeKind, type Entry } from './ledger';
import type { Cents } from './money';
import { pendingEntries } from './reconciliation';
import { previousTithes, titheProposal, type TitheTotals } from './tithe-of-tithes';

export type FortnightSummary = {
  tithes: Cents;
  offerings: Cents;
  fortnight: Cents;
  previous: {
    balance: Cents;
    closed: TitheTotals['previous']['closed'];
  };
  total: Cents;
};

export function fortnightSummary(
  funds: readonly Fund[],
  entries: readonly Entry[],
  lastClosed: TitheTotals['previous']['closed'],
): FortnightSummary {
  const previous = previousTithes(funds, entries, lastClosed);
  const offerings = pendingEntries(entries)
    .filter((entry) => (entry.type === 'INCOME' || entry.reversedType === 'INCOME') && incomeKind(entry) === 'OFFERING')
    .reduce((total, entry) => total + bookAmount(entry), 0n);
  const { tithes } = titheProposal(entries);
  const { balance } = previous;
  return {
    tithes,
    offerings,
    fortnight: tithes + offerings,
    previous: { balance, closed: previous.closed },
    total: tithes + offerings + balance,
  };
}
