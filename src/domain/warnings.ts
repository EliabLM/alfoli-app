import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { accountBalances, generalFund, type Entry, type PlannedEntry } from './ledger';
import { formatPesos, type Cents } from './money';

export type WarningCode = 'ACCOUNT_NEGATIVE' | 'FUND_NEGATIVE';

export type Warning = { code: WarningCode; message: string };

type Outflow = 'EXPENSE' | 'ACCOUNT_TRANSFER';

export function outflowWarning(type: Outflow, accountName: string, after: Cents): string | null {
  if (after >= 0n) return null;
  return type === 'EXPENSE'
    ? `Este gasto deja «${accountName}» en ${formatPesos(after)}. Revise que la plata salió de esa cuenta.`
    : `Este traslado deja «${accountName}» en ${formatPesos(after)}.`;
}

export function accountWarnings(
  book: { funds: readonly Fund[]; accounts: readonly MoneyAccount[]; entries: readonly Entry[] },
  entry: PlannedEntry,
): Warning[] {
  if (entry.type !== 'EXPENSE' && entry.type !== 'ACCOUNT_TRANSFER') return [];
  const general = generalFund(book.funds)?.id;
  if (general !== undefined && entry.fundId !== general) return [];
  const account = book.accounts.find((candidate) => candidate.id === entry.accountId);
  if (!account) return [];
  const after = (accountBalances(book.entries, general).get(account.id) ?? 0n) - entry.amount;
  const message = outflowWarning(entry.type, account.name, after);
  return message ? [{ code: 'ACCOUNT_NEGATIVE', message }] : [];
}

export function overdrawnAccounts(funds: readonly Fund[], accounts: readonly MoneyAccount[], entries: readonly Entry[]): string[] {
  const balances = accountBalances(entries, generalFund(funds)?.id);
  return accounts.filter((account) => (balances.get(account.id) ?? 0n) < 0n).map((account) => account.id);
}
