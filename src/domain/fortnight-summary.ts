/**
 * The summary of the fortnight (Resumen de la quincena), as the paper sheet of
 * the meeting (spec 128, stories 25 to 34). Pure: no database or framework.
 * Nothing of it is stored: it is added up from the book.
 */

import type { Fund } from './funds';
import { bookAmount, incomeKind, type Entry } from './ledger';
import type { Cents } from './money';
import { pendingEntries } from './reconciliation';
import { previousTithes, titheTransferSummary, type TitheTotals } from './tithe-of-tithes';

export type FortnightSummary = {
  /** The pending tithes, cash and transfer, anonymous ones included, net of their reversals. */
  tithes: Cents;
  /** The same of the offerings. */
  offerings: Cents;
  /** Tithes plus offerings. */
  fortnight: Cents;
  previous: {
    /** The fund General, as the last closing left it: the same Saldo anterior of the totals of tithes (issue #162). */
    balance: Cents;
    /** As in the totals of tithes: null before the first closing, when the balance is the opening one. */
    closed: TitheTotals['previous']['closed'];
  };
  /** The fortnight plus the previous balance. */
  total: Cents;
};

export function fortnightSummary(
  funds: readonly Fund[],
  entries: readonly Entry[],
  lastClosed: TitheTotals['previous']['closed'],
): FortnightSummary {
  const previous = previousTithes(funds, entries, lastClosed);
  // The pending offerings, net of the reversals of offerings.
  const offerings = pendingEntries(entries)
    .filter((entry) => (entry.type === 'INCOME' || entry.reversedType === 'INCOME') && incomeKind(entry) === 'OFFERING')
    .reduce((total, entry) => total + bookAmount(entry), 0n);
  // The pending tithes: the same figure the 10 % is proposed on.
  const { tithes } = titheTransferSummary(funds, entries, null);
  const { balance } = previous;
  return {
    tithes,
    offerings,
    fortnight: tithes + offerings,
    previous: { balance, closed: previous.closed },
    total: tithes + offerings + balance,
  };
}
