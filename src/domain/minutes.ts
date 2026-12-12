import { originalAccounts, type MoneyAccount } from './accounts';
import type { Fund } from './funds';
import {
  accountBalances,
  bookAmount,
  fundBalances,
  generalFund,
  incomeKind,
  type Entry,
  type LedgerRow,
  type ReversibleType,
} from './ledger';
import type { CountedCash } from './count';
import { distributionSheet, type AvailableMoney, type DistributionSheet } from './distribution';
import type { Cents } from './money';
import type { AccountDifference, Reconciliation } from './reconciliation';

export function isEarlierDated(date: string, fortnight: string): boolean {
  const [year, month, day] = fortnight.split('-').map(Number);
  const previous = day === 15 ? Date.UTC(year, month - 1, 0) : Date.UTC(year, month - 1, 15);
  return date <= new Date(previous).toISOString().slice(0, 10);
}

export function isLateEntry({ type, date }: Pick<Entry, 'type' | 'date'>, fortnight: string): boolean {
  return type !== 'OPENING_BALANCE' && isEarlierDated(date, fortnight);
}

export type LaterReversal = {
  takenBy: Pick<Reconciliation, 'id' | 'fortnight' | 'opening'> | null;
};

export function laterReversals(
  entries: readonly Entry[],
  closed: readonly Pick<Reconciliation, 'id' | 'fortnight' | 'opening'>[],
): Map<string, LaterReversal> {
  const taken = new Map(closed.map((reconciliation) => [reconciliation.id, reconciliation]));
  return new Map(
    entries.flatMap(({ reversesId, reconciliationId }) =>
      reversesId ? [[reversesId, { takenBy: taken.get(reconciliationId ?? '') ?? null }] as const] : [],
    ),
  );
}

export type TotalsLine = {
  id: string;
  income: Cents;
  expense: Cents;
  transfers: Cents;
  balance: Cents;
};

export type MinutesTotals = {
  byFund: (TotalsLine & { name: string })[];
  byAccount: (TotalsLine & { name: string })[];
  total: { income: Cents; expense: Cents; balance: Cents };
};

const kindOf = (entry: Pick<Entry, 'type' | 'reversedType'>) => (entry.type === 'REVERSAL' ? entry.reversedType : entry.type);

const add = <K>(map: Map<K, Cents>, key: K, amount: Cents) => map.set(key, (map.get(key) ?? 0n) + amount);

export function minutesTotals(
  funds: readonly Fund[],
  taken: readonly Entry[],
  atClosing: readonly Entry[],
  accounts: readonly MoneyAccount[] = [],
  fundId?: string,
): MinutesTotals {
  const income = { fund: new Map<string, Cents>(), account: new Map<string, Cents>() };
  const expense = { fund: new Map<string, Cents>(), account: new Map<string, Cents>() };
  for (const entry of taken) {
    const kind = kindOf(entry);
    if (kind !== 'INCOME' && kind !== 'EXPENSE') continue;
    const [column, amount] = kind === 'INCOME' ? [income, bookAmount(entry)] : [expense, -bookAmount(entry)];
    add(column.fund, entry.fundId, amount);
    if (fundId === undefined || entry.fundId === fundId) add(column.account, entry.accountId, amount);
  }
  const transfers = taken.filter((entry) => kindOf(entry) === 'FUND_TRANSFER' || kindOf(entry) === 'ACCOUNT_TRANSFER');
  const movedFunds = fundBalances(transfers);
  const movedAccounts = accountBalances(transfers, fundId);
  const fundBalance = fundBalances(atClosing);
  const accountBalance = accountBalances(atClosing, fundId);
  const moved = (line: TotalsLine) => Boolean(line.income || line.expense || line.transfers || line.balance);

  const byFund = funds
    .map((fund) => ({
      id: fund.id,
      name: fund.name,
      income: income.fund.get(fund.id) ?? 0n,
      expense: expense.fund.get(fund.id) ?? 0n,
      transfers: movedFunds.get(fund.id) ?? 0n,
      balance: fundBalance.get(fund.id) ?? 0n,
    }))
    .filter(moved);
  const always = new Set(originalAccounts(accounts).map((account) => account.id));
  const byAccount = accounts
    .map((account) => ({
      id: account.id,
      name: account.name,
      income: income.account.get(account.id) ?? 0n,
      expense: expense.account.get(account.id) ?? 0n,
      transfers: movedAccounts.get(account.id) ?? 0n,
      balance: accountBalance.get(account.id) ?? 0n,
    }))
    .filter((line) => always.has(line.id) || moved(line));
  const sum = (amounts: Cents[]) => amounts.reduce((total, amount) => total + amount, 0n);

  return {
    byFund,
    byAccount,
    total: {
      income: sum(byFund.map((line) => line.income)),
      expense: sum(byFund.map((line) => line.expense)),
      balance: sum(byFund.map((line) => line.balance)),
    },
  };
}

export type MinutesRow = Pick<
  LedgerRow,
  'id' | 'type' | 'fundId' | 'incomeClass' | 'toFundId' | 'accountId' | 'amount' | 'net' | 'memberName' | 'anonymous'
> & {
  reversedType: ReversibleType | null;
  distribution?: boolean;
  distributionLine?: { id: string; position: number; part: number } | null;
  reversesDistribution?: boolean;
};

export type MinutesBlockKind =
  | 'OPENING'
  | 'TITHES'
  | 'OFFERINGS'
  | 'OTHER_INCOMES'
  | 'DISTRIBUTION'
  | 'OTHER_EXPENSES'
  | 'TRANSFERS'
  | 'REVERSALS';

export type MinutesBlock<R extends MinutesRow = MinutesRow> = {
  kind: MinutesBlockKind;
  rows: R[];
  subtotal: Cents;
  byAccount: MinutesAccountLine[];
};

export type MinutesAccountLine = {
  accountId: string;
  name: string;
  amount: Cents;
  check?: AccountDifference;
};

export type MinutesControl = {
  accounts: AccountDifference[];
  countedCash: CountedCash | null;
};

export type MinutesClosing = {
  opening: boolean;
  differences: readonly AccountDifference[];
  countedCash: CountedCash | null;
  available?: readonly AvailableMoney[];
};

export type MinutesSummary = {
  tithes: Cents;
  offerings: Cents;
  fortnight: Cents;
  previous: Cents;
  total: Cents;
  distributed: Cents;
  left: Cents;
};

export type MinutesSheet<R extends MinutesRow = MinutesRow> = {
  summary: MinutesSummary;
  blocks: MinutesBlock<R>[];
  control: MinutesControl | null;
  distribution: DistributionSheet | null;
};

export function minutesSheet<R extends MinutesRow>(
  funds: readonly Fund[],
  accounts: readonly Pick<MoneyAccount, 'id' | 'name'>[],
  rows: readonly R[],
  before: readonly Entry[],
  closing: MinutesClosing,
): MinutesSheet<R> {
  const fundKind = new Map(funds.map((fund) => [fund.id, fund]));
  const incomeOf = (row: MinutesRow) => incomeKind(row);
  const isTitheOfTithes = (row: MinutesRow) =>
    row.type === 'FUND_TRANSFER' && fundKind.get(row.toFundId ?? '')?.kind === 'TITHE_OF_TITHES';

  const blockOf = (row: R): MinutesBlockKind => {
    if (row.type === 'REVERSAL') return 'REVERSALS';
    if (row.type === 'OPENING_BALANCE') return 'OPENING';
    const goesOut = row.type === 'EXPENSE' || row.type === 'FUND_TRANSFER';
    if (!closing.opening && goesOut && (row.distribution || isTitheOfTithes(row))) return 'DISTRIBUTION';
    if (row.type === 'INCOME') {
      const kind = incomeOf(row);
      return kind === 'TITHE' ? 'TITHES' : kind === 'OFFERING' ? 'OFFERINGS' : 'OTHER_INCOMES';
    }
    return row.type === 'EXPENSE' ? 'OTHER_EXPENSES' : 'TRANSFERS';
  };

  const grouped = new Map<MinutesBlockKind, R[]>(BLOCK_ORDER.map((kind) => [kind, []]));
  for (const row of rows) grouped.get(blockOf(row))!.push(row);
  const place = (row: MinutesRow) => [Number(!isTitheOfTithes(row)), row.distributionLine?.position ?? -1, row.distributionLine?.part ?? -1];
  grouped.get('DISTRIBUTION')!.sort((a, b) => {
    const [x, y] = [place(a), place(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  grouped.get('TITHES')!.sort(byMember);

  const shown = (kind: MinutesBlockKind) => grouped.get(kind)!.length > 0 || (closing.opening && kind === 'OPENING');
  const blocks = BLOCK_ORDER.filter(shown).map((kind): MinutesBlock<R> => {
    const blockRows = grouped.get(kind)!;
    const moves = kind === 'DISTRIBUTION' || kind === 'TRANSFERS';
    return {
      kind,
      rows: blockRows,
      subtotal: sum(blockRows.map((row) => (moves ? row.amount : row.net))),
      byAccount:
        kind === 'TITHES'
          ? subtotalByAccount(blockRows, accounts)
          : kind === 'OPENING'
            ? openingByAccount(blockRows, accounts, closing.differences)
            : [],
    };
  });

  const incomes = (kind: 'TITHE' | 'OFFERING') =>
    sum(rows.filter((row) => kindOf(row) === 'INCOME' && incomeOf(row) === kind).map((row) => row.net));
  const tithes = incomes('TITHE');
  const offerings = incomes('OFFERING');
  const general = generalFund(funds);
  const previous = (general && fundBalances(before).get(general.id)) || 0n;
  const total = tithes + offerings + previous;
  const distributionBlock = blocks.find((one) => one.kind === 'DISTRIBUTION');
  const givenBack = sum(rows.filter((row) => row.type === 'REVERSAL' && row.reversesDistribution).map((row) => row.amount));
  const distributed = (distributionBlock?.subtotal ?? 0n) - givenBack;
  return {
    summary: { tithes, offerings, fortnight: tithes + offerings, previous, total, distributed, left: total - distributed },
    blocks,
    control: closing.opening ? null : { accounts: [...closing.differences], countedCash: closing.countedCash },
    distribution: distributionBlock?.rows.some((row) => row.distributionLine)
      ? distributionMoney(distributionBlock.rows, accounts, closing.available ?? [])
      : null,
  };
}

const BLOCK_ORDER: MinutesBlockKind[] = [
  'OPENING',
  'TITHES',
  'OFFERINGS',
  'OTHER_INCOMES',
  'DISTRIBUTION',
  'OTHER_EXPENSES',
  'TRANSFERS',
  'REVERSALS',
];

const sum = (amounts: readonly Cents[]) => amounts.reduce((total, amount) => total + amount, 0n);

function distributionMoney(
  rows: readonly MinutesRow[],
  accounts: readonly Pick<MoneyAccount, 'id' | 'name'>[],
  available: readonly AvailableMoney[],
): DistributionSheet {
  const used = new Set(rows.map((row) => row.accountId));
  const money = accounts.flatMap((account): AvailableMoney[] => {
    const had = available.find((one) => one.accountId === account.id)?.available ?? 0n;
    return had !== 0n || used.has(account.id) ? [{ accountId: account.id, name: account.name, available: had }] : [];
  });
  return distributionSheet(money, rows.map((row) => ({ parts: [{ accountId: row.accountId, amount: row.amount }] })));
}

function byMember(a: MinutesRow, b: MinutesRow): number {
  if (!a.memberName || !b.memberName) return Number(!a.memberName) - Number(!b.memberName);
  return a.memberName.localeCompare(b.memberName, 'es', { sensitivity: 'base' });
}

function subtotalByAccount(rows: readonly MinutesRow[], accounts: readonly Pick<MoneyAccount, 'id' | 'name'>[]) {
  const amounts = new Map<string, Cents>();
  for (const row of rows) add(amounts, row.accountId, row.net);
  return accounts
    .filter((account) => amounts.has(account.id))
    .map((account) => ({ accountId: account.id, name: account.name, amount: amounts.get(account.id)! }));
}

function openingByAccount(
  rows: readonly MinutesRow[],
  accounts: readonly Pick<MoneyAccount, 'id' | 'name'>[],
  differences: readonly AccountDifference[],
): MinutesAccountLine[] {
  const amounts = new Map<string, Cents>();
  for (const row of rows) add(amounts, row.accountId, row.net);
  const atClosing = new Map(differences.map((line) => [line.accountId, line]));
  return accounts
    .filter((account) => amounts.has(account.id) || atClosing.has(account.id))
    .map((account) => {
      const line = atClosing.get(account.id);
      return {
        accountId: account.id,
        name: account.name,
        amount: amounts.get(account.id) ?? 0n,
        ...(line && (line.difference || line.note) ? { check: line } : {}),
      };
    });
}
