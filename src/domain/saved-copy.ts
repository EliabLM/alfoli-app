import type { MoneyAccount } from './accounts';
import type { Entry, Ledger, LedgerRow } from './ledger';
import type { LedgerPage, LedgerPageRequest } from './ledger-page';

export type LedgerCopy = Omit<Ledger, 'rows'> & { revision: number; rows: LedgerRow[]; positions: Record<string, string> };

export function ledgerCopyPart(book: Ledger, entries: readonly Entry[], shown: readonly LedgerRow[], revision: number): LedgerCopy {
  void entries;
  void shown;
  return { ...book, rows: [], positions: {}, revision };
}

export function mergeLedgerCopy(saved: LedgerCopy | null | undefined, incoming: LedgerCopy): LedgerCopy {
  void saved;
  return incoming;
}

export function savedLedgerPage(copy: LedgerCopy, accounts: readonly MoneyAccount[], request: LedgerPageRequest = {}): LedgerPage {
  void accounts;
  void request;
  throw new Error(`${copy.revision}`);
}

export function copyTimeLabel(savedAt: Date, now: Date): string {
  return `${savedAt.getTime()}${now.getTime()}`;
}
