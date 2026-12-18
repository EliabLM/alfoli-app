import { onlySet, queryOf, type QueryParams } from './query-filters';

export type HistoryYear = number | 'ALL';

export type HistoryFilters = { year?: HistoryYear; month?: number };

export type HistoryPeriod = { year: HistoryYear; month?: number };

export const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

const ALL_WORD = 'todos';

function yearFrom(text: string | null): HistoryYear | undefined {
  if (text === ALL_WORD) return 'ALL';
  return text && /^\d{4}$/.test(text) ? Number(text) : undefined;
}

function monthFrom(text: string | null): number | undefined {
  const month = text && /^\d{1,2}$/.test(text) ? Number(text) : 0;
  return month >= 1 && month <= 12 ? month : undefined;
}

export function readHistoryFilters(params: QueryParams): HistoryFilters {
  return onlySet({ year: yearFrom(params.get('anio')), month: monthFrom(params.get('mes')) });
}

export function historyFiltersToQuery({ year, month }: HistoryFilters): string {
  return queryOf({
    anio: year === 'ALL' ? ALL_WORD : year?.toString(),
    mes: year === 'ALL' ? undefined : month?.toString(),
  });
}

export function historyYears(dates: readonly string[], currentYear: number): number[] {
  const years = new Set([currentYear, ...dates.map((date) => Number(date.slice(0, 4)))]);
  return [...years].sort((a, b) => b - a);
}

export function resolveHistoryFilters(
  { year, month }: HistoryFilters,
  years: readonly number[],
  currentYear: number,
): { period: HistoryPeriod; filters: HistoryFilters } {
  if (year === 'ALL') return { period: { year }, filters: { year } };
  const offered = typeof year === 'number' && years.includes(year) ? year : undefined;
  return {
    period: onlySet({ year: offered ?? currentYear, month }),
    filters: onlySet({ year: offered, month }),
  };
}

export function inPeriod(date: string, { year, month }: HistoryPeriod): boolean {
  if (year === 'ALL') return true;
  return Number(date.slice(0, 4)) === year && (!month || Number(date.slice(5, 7)) === month);
}

export function periodLabel({ year, month }: HistoryPeriod): string {
  if (year === 'ALL') return 'desde siempre';
  return month ? `${MONTH_NAMES[month - 1]} de ${year}` : String(year);
}
