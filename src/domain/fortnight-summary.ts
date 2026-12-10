/**
 * The summary of the fortnight (Resumen de la quincena), as the paper sheet of
 * the meeting (spec 128, stories 25 to 34). Pure: no database or framework.
 * Nothing of it is stored: it is added up from the book.
 */

import type { Fund } from './funds';
import type { Entry } from './ledger';
import { minutesTotals } from './minutes';
import type { Cents } from './money';
import { pendingEntries } from './reconciliation';
import { entriesBehind, previousTithes, titheTransferSummary, type TitheTotals } from './tithe-of-tithes';

export type FortnightSummary = {
  /** The pending tithes, cash and transfer, anonymous ones included, net of their reversals. */
  tithes: Cents;
  /** The same of the offerings. */
  offerings: Cents;
  /** Tithes plus offerings. */
  fortnight: Cents;
  previous: {
    /** The tithes and offerings funds together, as the last closing left them. */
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
  // The offerings are added up as the minutes do it, fund by fund.
  const offeringsId = funds.find((fund) => fund.kind === 'OFFERINGS')?.id;
  const offering = minutesTotals(funds, pendingEntries(entries), entriesBehind(entries, lastClosed)).byFund.find(
    (line) => line.id === offeringsId,
  );
  // The pending tithes: the same figure the 10 % is proposed on.
  const { tithes } = titheTransferSummary(funds, entries, null);
  const offerings = offering?.income ?? 0n;
  const balance = previous.balance + (offering?.balance ?? 0n);
  return {
    tithes,
    offerings,
    fortnight: tithes + offerings,
    previous: { balance, closed: previous.closed },
    total: tithes + offerings + balance,
  };
}
