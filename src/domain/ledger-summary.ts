import { cashAccount, type MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { incomeKind, ledger, type Entry, type IncomeClass, type LedgerRow } from './ledger';
import type { Member } from './members';
import type { Cents } from './money';
import { pendingEntries } from './reconciliation';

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

type Row = Exclude<keyof LedgerSummary, 'tithes' | 'offerings'>;

const INCOME_ROWS: Record<IncomeClass, { cash: Row; digital: Row }> = {
  TITHE: { cash: 'cashTithes', digital: 'digitalTithes' },
  OFFERING: { cash: 'cashOfferings', digital: 'digitalOfferings' },
};

function rowOf(line: LedgerRow, cashId: string | undefined): Row {
  if (line.type === 'EXPENSE') return 'expenses';
  const kind = incomeKind(line);
  if (line.type !== 'INCOME' || kind === 'OTHER') return 'others';
  return INCOME_ROWS[kind][line.accountId === cashId ? 'cash' : 'digital'];
}

const both = (a: SummaryTotal, b: SummaryTotal): SummaryTotal => ({ count: a.count + b.count, total: a.total + b.total });

export function ledgerSummary(
  funds: readonly Fund[],
  members: readonly Member[],
  entries: readonly Entry[],
  accounts: readonly MoneyAccount[],
): LedgerSummary {
  const cashId = cashAccount(accounts)?.id;
  const { rows } = ledger(funds, pendingEntries(entries), { members, accounts });
  const group = (row: Row): SummaryGroup => {
    const lines = rows.filter((line) => rowOf(line, cashId) === row);
    return { count: lines.length, total: lines.reduce((sum, line) => sum + line.net, 0n), lines };
  };
  const cashTithes = group('cashTithes');
  const digitalTithes = group('digitalTithes');
  const cashOfferings = group('cashOfferings');
  const digitalOfferings = group('digitalOfferings');
  return {
    cashTithes,
    digitalTithes,
    tithes: both(cashTithes, digitalTithes),
    cashOfferings,
    digitalOfferings,
    offerings: both(cashOfferings, digitalOfferings),
    expenses: group('expenses'),
    others: group('others'),
  };
}
