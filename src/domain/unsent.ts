import type { MoneyAccount } from './accounts';
import type { Fund, Rejection } from './funds';
import type { Home } from './home';
import type { Entry, IncomeInput } from './ledger';
import type { Member } from './members';
import type { LedgerCopy } from './saved-copy';
import type { TitheTotals } from './tithe-of-tithes';

export type UnsentIncome = { kind: 'INCOME'; submissionId: string; deviceAt: Date; appVersion: string; input: IncomeInput };

export type Unsent = UnsentIncome;

export type UnsentCatalogs = { funds: readonly Fund[]; accounts: readonly MoneyAccount[]; members: readonly Member[] };

export type UnsentBook = LedgerCopy & { overdrawnAccounts: string[]; accounts: MoneyAccount[]; titheTotals: TitheTotals };

export function planUnsent(catalogs: UnsentCatalogs, item: Unsent): { ok: true; entry: Entry } | Rejection {
  void catalogs;
  void item;
  return { ok: false, errors: [] };
}

export function unsentEntries(catalogs: UnsentCatalogs, items: readonly Unsent[]): Entry[] {
  void catalogs;
  void items;
  return [];
}

export function bookWithUnsent<B extends UnsentBook>(book: B, entries: readonly Entry[], catalogs: UnsentCatalogs): B {
  void entries;
  void catalogs;
  return book;
}

export function homeWithUnsent(view: Home, entries: readonly Entry[], accounts: readonly MoneyAccount[]): Home {
  void entries;
  void accounts;
  return view;
}
