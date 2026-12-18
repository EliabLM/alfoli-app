import {
  historyFiltersToQuery,
  historyYears,
  inPeriod,
  resolveHistoryFilters,
  type HistoryFilters,
  type HistoryPeriod,
} from './member-history-filters';
import type { Cents } from './money';
import { pageOf, type Page } from './pagination';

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

const DEFAULT_CONCEPT: Record<HistoryKind, string> = { TITHE: 'Diezmo', OFFERING: 'Ofrenda' };

const kindOf = (incomeClass: string | null): HistoryKind | null =>
  incomeClass === 'TITHE' || incomeClass === 'OFFERING' ? incomeClass : null;

const positionOf = ({ date, recordedAt, id }: HistorySource): string => `${date}|${recordedAt.toISOString()}|${id}`;

const mostRecentFirst = (a: HistorySource, b: HistorySource) => {
  const [first, second] = [positionOf(a), positionOf(b)];
  return first < second ? 1 : first > second ? -1 : 0;
};

export function memberHistoryLines(memberId: string, entries: readonly HistorySource[]): HistoryLine[] {
  const mine = entries.filter((entry) => entry.memberId === memberId);
  const reversals = new Map(
    mine.flatMap((entry) => (entry.type === 'REVERSAL' && entry.reversesId ? [[entry.reversesId, entry] as const] : [])),
  );
  return mine
    .filter((entry) => entry.type === 'INCOME' && kindOf(entry.incomeClass))
    .sort(mostRecentFirst)
    .map((entry) => {
      const kind = kindOf(entry.incomeClass)!;
      const undone = reversals.get(entry.id);
      return {
        id: entry.id,
        date: entry.date,
        kind,
        amount: entry.amount,
        accountId: entry.accountId,
        reconciliationId: entry.reconciliationId,
        concept: entry.concept === DEFAULT_CONCEPT[kind] ? null : entry.concept,
        reversal: undone ? { reconciliationId: undone.reconciliationId } : null,
      };
    });
}

export function historyTotals(lines: readonly HistoryLine[]): HistoryTotals {
  const sum = (kind: HistoryKind) =>
    lines.reduce((total, line) => (line.kind === kind && !line.reversal ? total + line.amount : total), 0n);
  const tithes = sum('TITHE');
  const offerings = sum('OFFERING');
  return { tithes, offerings, total: tithes + offerings };
}

export function memberHistory(memberId: string, entries: readonly HistorySource[]): MemberHistory {
  const lines = memberHistoryLines(memberId, entries);
  return { lines, totals: historyTotals(lines) };
}

export type HistoryPageRequest = { filters?: HistoryFilters; currentYear: number; after?: string; size?: number };

export type FilteredHistory = {
  page: Page<HistoryLine>;
  totals: HistoryTotals;
  years: number[];
  period: HistoryPeriod;
  query: string;
  recorded: number;
};

export function memberHistoryPage(
  memberId: string,
  entries: readonly HistorySource[],
  { filters = {}, currentYear, after, size }: HistoryPageRequest,
): FilteredHistory {
  const lines = memberHistoryLines(memberId, entries);
  const positions = new Map(entries.map((entry) => [entry.id, positionOf(entry)]));
  const years = historyYears(lines.map(({ date }) => date), currentYear);
  const { period, filters: used } = resolveHistoryFilters(filters, years, currentYear);
  const inside = lines.filter(({ date }) => inPeriod(date, period));
  return {
    page: pageOf(inside, ({ id }) => positions.get(id)!, { after, size }),
    totals: historyTotals(inside),
    years,
    period,
    query: historyFiltersToQuery(used),
    recorded: lines.length,
  };
}
