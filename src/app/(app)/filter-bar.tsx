import type { DateRange } from '@/domain/date-filters';
import type { Noun } from './load-more';

type Named = { key: string; label: string };

export type DatesFilter = Named & { type: 'dates'; range: DateRange; today: string; onChange: (range: DateRange) => void };

export type OptionsFilter = Named & {
  type: 'options';
  options: { value: string; label: string }[];
  selected: string[];
  multiple?: boolean;
  sheet: 'chips' | 'select';
  all?: string;
  onChange: (selected: string[]) => void;
};

export type Filter = DatesFilter | OptionsFilter;

export function FilterBar(props: {
  title: string;
  titleId: string;
  groupLabel: string;
  sheetTitle: string;
  filters: Filter[];
  shown: number;
  total: number;
  noun: Noun;
  waiting: boolean;
  onClear: () => void;
}) {
  void props;
  return null;
}

export function NoResults(props: { title: string; onClear: () => void }) {
  void props;
  return null;
}
