import type { MoreStatus } from './use-pages';

export type Noun = readonly [one: string, many: string];

export function countOf(_count: number, _noun: Noun): string {
  return '';
}

export function shownOf(_shown: number, _total: number, _noun: Noun): string {
  return '';
}

export function LoadMore(_props: {
  shown: number;
  total: number;
  noun: Noun;
  filtered: boolean;
  status: MoreStatus;
  onMore: () => void;
  className?: string;
}) {
  return null;
}
