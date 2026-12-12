import type { LedgerRow } from './ledger';

export type EntryKind = 'TITHE' | 'ANONYMOUS_TITHE' | 'OFFERING' | 'EXPENSE' | 'ACCOUNT_TRANSFER' | 'FUND_TRANSFER' | 'REVERSAL';

export const ENTRY_KINDS: { id: EntryKind; name: string; word: string }[] = [];

export function entryKind(row: Pick<LedgerRow, 'type' | 'incomeClass' | 'anonymous'>): EntryKind | null {
  return row.type === 'OPENING_BALANCE' ? null : null;
}
