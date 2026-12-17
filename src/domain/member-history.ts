import type { Cents } from './money';

export type HistorySource = {
  id: string;
  type: string;
  incomeClass: string | null;
  memberId: string | null;
  date: string;
  concept: string;
  amount: Cents;
  accountId: string;
  reconciliationId: string | null;
  reversesId: string | null;
  recordedAt: Date;
};

export type HistoryKind = 'TITHE' | 'OFFERING';

export type HistoryReversal = { reconciliationId: string | null };

export type HistoryLine = {
  id: string;
  date: string;
  kind: HistoryKind;
  amount: Cents;
  accountId: string;
  reconciliationId: string | null;
  concept: string | null;
  reversal: HistoryReversal | null;
};

export type HistoryTotals = { tithes: Cents; offerings: Cents; total: Cents };

export type MemberHistory = { lines: HistoryLine[]; totals: HistoryTotals };

export function memberHistoryLines(_memberId: string, _entries: readonly HistorySource[]): HistoryLine[] {
  return [];
}

export function historyTotals(_lines: readonly HistoryLine[]): HistoryTotals {
  return { tithes: 0n, offerings: 0n, total: 0n };
}

export function memberHistory(memberId: string, entries: readonly HistorySource[]): MemberHistory {
  const lines = memberHistoryLines(memberId, entries);
  return { lines, totals: historyTotals(lines) };
}
