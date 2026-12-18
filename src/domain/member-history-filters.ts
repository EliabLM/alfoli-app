import type { QueryParams } from './query-filters';

export type HistoryYear = number | 'ALL';

export type HistoryFilters = { year?: HistoryYear; month?: number };

export type HistoryPeriod = { year: HistoryYear; month?: number };

export function readHistoryFilters(_params: QueryParams): HistoryFilters {
  return {};
}

export function historyFiltersToQuery(_filters: HistoryFilters): string {
  return '';
}

export function historyYears(_dates: readonly string[], currentYear: number): number[] {
  return [currentYear];
}

export function resolveHistoryFilters(
  _filters: HistoryFilters,
  _years: readonly number[],
  currentYear: number,
): { period: HistoryPeriod; filters: HistoryFilters } {
  return { period: { year: currentYear }, filters: {} };
}

export function inPeriod(_date: string, _period: HistoryPeriod): boolean {
  return true;
}

export function periodLabel(_period: HistoryPeriod): string {
  return '';
}
