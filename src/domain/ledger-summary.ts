import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import type { Entry, LedgerRow } from './ledger';
import type { Member } from './members';
import type { Cents } from './money';

export type SummaryTotal = { count: number; total: Cents };

export type SummaryGroup = SummaryTotal & { lines: LedgerRow[] };

export type LedgerSummary = {
  cashTithes: SummaryGroup;
  digitalTithes: SummaryGroup;
  tithes: SummaryTotal;
  cashOfferings: SummaryGroup;
  digitalOfferings: SummaryGroup;
  offerings: SummaryTotal;
  expenses: SummaryGroup;
  others: SummaryGroup;
};

const NOTHING: SummaryGroup = { count: 0, total: 0n, lines: [] };

export function ledgerSummary(
  _funds: readonly Fund[],
  _members: readonly Member[],
  _entries: readonly Entry[],
  _accounts: readonly MoneyAccount[],
): LedgerSummary {
  return {
    cashTithes: NOTHING,
    digitalTithes: NOTHING,
    tithes: NOTHING,
    cashOfferings: NOTHING,
    digitalOfferings: NOTHING,
    offerings: NOTHING,
    expenses: NOTHING,
    others: NOTHING,
  };
}
