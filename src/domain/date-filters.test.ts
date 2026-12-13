import { describe, expect, it } from 'vitest';
import { activeRange, dateRangeQuery, dateShortcuts, instantRange, isBackwards, rangeLabel, rangeTitle, readDateRange } from './date-filters';

const read = (query: string) => readDateRange(new URLSearchParams(query));
const shortcut = (today: string, label: string) => {
  const found = dateShortcuts(today).find((item) => item.label === label)!;
  return [found.from, found.to];
};

describe('dateShortcuts: the halves of the month of the meeting', () => {
  it('offers the four shortcuts of the Design', () => {
    expect(dateShortcuts('2026-12-12').map((item) => item.label)).toEqual(['Esta quincena', 'Quincena anterior', 'Este mes', 'Este año']);
  });

  it.each([
    ['2026-12-15', ['2026-12-01', '2026-12-15'], ['2026-11-16', '2026-11-30']],
    ['2026-12-16', ['2026-12-16', '2026-12-31'], ['2026-12-01', '2026-12-15']],
    ['2026-12-31', ['2026-12-16', '2026-12-31'], ['2026-12-01', '2026-12-15']],
    ['2027-01-01', ['2027-01-01', '2027-01-15'], ['2026-12-16', '2026-12-31']],
    ['2027-02-20', ['2027-02-16', '2027-02-28'], ['2027-02-01', '2027-02-15']],
    ['2028-03-01', ['2028-03-01', '2028-03-15'], ['2028-02-16', '2028-02-29']],
  ])('on %s', (today, current, previous) => {
    expect(shortcut(today, 'Esta quincena')).toEqual(current);
    expect(shortcut(today, 'Quincena anterior')).toEqual(previous);
  });

  it('gives the whole month and the whole year', () => {
    expect(shortcut('2028-02-10', 'Este mes')).toEqual(['2028-02-01', '2028-02-29']);
    expect(shortcut('2028-02-10', 'Este año')).toEqual(['2028-01-01', '2028-12-31']);
  });
});

describe('the dates of the address', () => {
  it('reads each date on its own', () => {
    expect(read('desde=2026-11-01&hasta=2026-11-30')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(read('desde=2026-11-01')).toEqual({ from: '2026-11-01' });
    expect(read('hasta=2026-11-30')).toEqual({ to: '2026-11-30' });
  });

  it.each(['', 'desde=0000-01-01', 'hasta=9999-12-31', 'desde=ayer', 'desde=2026-02-30', 'desde=2026-13-01', 'desde=26-01-01', 'desde=2026-1-5'])('ignores «%s»', (query) => {
    expect(read(query)).toEqual({});
  });

  it('writes them back with the same names', () => {
    expect(dateRangeQuery({ from: '2026-11-01', to: '2026-11-30' })).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(dateRangeQuery({})).toEqual({ desde: undefined, hasta: undefined });
  });

  it('keeps a backwards range but does not filter with it', () => {
    const backwards = { from: '2026-11-30', to: '2026-11-01' };
    expect(read('desde=2026-11-30&hasta=2026-11-01')).toEqual(backwards);
    expect(isBackwards(backwards)).toBe(true);
    expect(activeRange(backwards)).toEqual({});
    expect(isBackwards({ from: '2026-11-01', to: '2026-11-01' })).toBe(false);
    expect(isBackwards({ from: '2026-11-01' })).toBe(false);
    expect(activeRange({ from: '2026-11-01' })).toEqual({ from: '2026-11-01' });
  });
});

describe('instantRange: the days of Bogotá', () => {
  it('takes from the first instant of the first day until the first of the day after the last', () => {
    expect(instantRange({ from: '2026-12-31', to: '2026-12-31' })).toEqual({
      gte: new Date('2026-12-31T05:00:00.000Z'),
      lt: new Date('2027-01-01T05:00:00.000Z'),
    });
    expect(instantRange({ from: '2026-12-01' })).toEqual({ gte: new Date('2026-12-01T05:00:00.000Z') });
    expect(instantRange({ to: '2026-12-01' })).toEqual({ lt: new Date('2026-12-02T05:00:00.000Z') });
    expect(instantRange({ from: '2026-12-02', to: '2026-12-01' })).toEqual({});
  });
});

describe('rangeLabel', () => {
  it.each([
    [{ from: '2026-11-01' }, 'Desde 1 nov 2026'],
    [{ to: '2026-11-30' }, 'Hasta 30 nov 2026'],
    [{ from: '2026-11-05', to: '2026-11-05' }, '5 nov 2026'],
    [{ from: '2026-11-02', to: '2026-11-20' }, '2–20 nov 2026'],
    [{ from: '2026-11-16', to: '2026-12-10' }, '16 nov – 10 dic 2026'],
    [{ from: '2025-12-16', to: '2026-01-10' }, '16 dic 2025 – 10 ene 2026'],
  ])('writes %o', (range, label) => {
    expect(rangeLabel(range, '2027-06-01')).toBe(label);
  });

  it('says the name of the shortcut when the dates are the ones of it', () => {
    expect(rangeLabel({ from: '2026-12-01', to: '2026-12-15' }, '2026-12-12')).toBe('Esta quincena');
    expect(rangeLabel({ from: '2026-11-16', to: '2026-11-30' }, '2026-12-12')).toBe('Quincena anterior');
  });
});

describe('rangeTitle: the range written in full, over its summary', () => {
  it.each([
    [{ from: '2026-11-01', to: '2026-11-30' }, '1 al 30 de noviembre de 2026'],
    [{ from: '2026-11-16', to: '2026-12-15' }, '16 de noviembre al 15 de diciembre de 2026'],
    [{ from: '2025-12-16', to: '2026-01-15' }, '16 de diciembre de 2025 al 15 de enero de 2026'],
    [{ from: '2026-12-06', to: '2026-12-06' }, '6 de diciembre de 2026'],
    [{ from: '2026-05-01' }, 'Desde el 1 de mayo de 2026'],
    [{ to: '2026-09-30' }, 'Hasta el 30 de septiembre de 2026'],
  ])('%j is «%s»', (range, title) => {
    expect(rangeTitle(range)).toBe(title);
  });
});
