import type { QueryParams } from './query-filters';

export type DateRange = { from?: string; to?: string };

export type DateShortcut = { label: string; from: string; to: string };

export function readDateRange(params: QueryParams): DateRange {
  void params;
  return {};
}

export function dateRangeQuery(range: DateRange): { desde?: string; hasta?: string } {
  void range;
  return {};
}

export function isBackwards(range: DateRange): boolean {
  void range;
  return false;
}

export function activeRange(range: DateRange): DateRange {
  void range;
  return {};
}

export function instantRange(range: DateRange): { gte?: Date; lt?: Date } {
  void range;
  return {};
}

export function dateShortcuts(today: string): DateShortcut[] {
  void today;
  return [];
}

export function rangeLabel(range: DateRange, today: string): string {
  void range;
  void today;
  return '';
}
