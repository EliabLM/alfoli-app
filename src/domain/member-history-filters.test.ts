import { describe, expect, it } from 'vitest';
import {
  historyFiltersToQuery,
  historyYears,
  inPeriod,
  periodLabel,
  readHistoryFilters,
  resolveHistoryFilters,
} from './member-history-filters';

const read = (query: string) => readHistoryFilters(new URLSearchParams(query));

describe('the year and the month of the history in the address', () => {
  it('reads the year, the word «todos» and the month', () => {
    expect(read('anio=2025&mes=11')).toEqual({ year: 2025, month: 11 });
    expect(read('anio=todos')).toEqual({ year: 'ALL' });
    expect(read('mes=3')).toEqual({ month: 3 });
  });

  it('ignores a value that is not a year or a month', () => {
    expect(read('anio=abc&mes=13')).toEqual({});
    expect(read('anio=20&mes=0')).toEqual({});
    expect(read('anio=2026.5&mes=1.5')).toEqual({});
    expect(read('anio=&mes=')).toEqual({});
    expect(read('anio=Todos')).toEqual({});
  });

  it('writes them back, and nothing when nothing was asked', () => {
    expect(historyFiltersToQuery({ year: 2025, month: 11 })).toBe('anio=2025&mes=11');
    expect(historyFiltersToQuery({ year: 'ALL' })).toBe('anio=todos');
    expect(historyFiltersToQuery({})).toBe('');
  });
});

describe('the years the history offers', () => {
  it('are the years with a line plus the current one, the latest first', () => {
    expect(historyYears(['2024-03-01', '2025-12-31', '2025-01-01'], 2026)).toEqual([2026, 2025, 2024]);
  });

  it('keeps the current year when it already has lines, once', () => {
    expect(historyYears(['2026-01-05', '2026-02-05'], 2026)).toEqual([2026]);
  });

  it('is only the current year for a member with nothing', () => {
    expect(historyYears([], 2026)).toEqual([2026]);
  });
});

describe('resolving what was asked against what is offered', () => {
  const years = [2026, 2025];

  it('uses the current year when no year was asked', () => {
    expect(resolveHistoryFilters({}, years, 2026)).toEqual({ period: { year: 2026 }, filters: {} });
  });

  it('keeps an offered year and a month inside it', () => {
    expect(resolveHistoryFilters({ year: 2025, month: 11 }, years, 2026)).toEqual({
      period: { year: 2025, month: 11 },
      filters: { year: 2025, month: 11 },
    });
  });

  it('ignores a year the member has no lines in, and keeps the month for the current year', () => {
    expect(resolveHistoryFilters({ year: 2019, month: 4 }, years, 2026)).toEqual({
      period: { year: 2026, month: 4 },
      filters: { month: 4 },
    });
  });

  it('shows every year and drops the month when the year is «todos»', () => {
    expect(resolveHistoryFilters({ year: 'ALL', month: 4 }, years, 2026)).toEqual({
      period: { year: 'ALL' },
      filters: { year: 'ALL' },
    });
  });
});

describe('the period of a line, by the date of the movement', () => {
  it('matches a day in the year and in the month', () => {
    expect(inPeriod('2026-11-30', { year: 2026, month: 11 })).toBe(true);
    expect(inPeriod('2026-12-01', { year: 2026, month: 11 })).toBe(false);
    expect(inPeriod('2025-11-15', { year: 2026, month: 11 })).toBe(false);
  });

  it('matches any month of the year, or any date for «todos»', () => {
    expect(inPeriod('2026-01-01', { year: 2026 })).toBe(true);
    expect(inPeriod('2025-12-31', { year: 2026 })).toBe(false);
    expect(inPeriod('2019-06-01', { year: 'ALL' })).toBe(true);
  });
});

describe('the name of a period', () => {
  it('says the month and the year, the year alone, or since ever', () => {
    expect(periodLabel({ year: 2026, month: 11 })).toBe('noviembre de 2026');
    expect(periodLabel({ year: 2026 })).toBe('2026');
    expect(periodLabel({ year: 'ALL' })).toBe('desde siempre');
  });
});
