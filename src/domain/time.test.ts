import { describe, expect, it } from 'vitest';
import { clockLabel, dayHeading, dayLabel, localDate, longDayLabel, relativeDay } from './time';

describe('localDate', () => {
  it('gives the Bogotá date of an instant that is already tomorrow in UTC', () => {
    expect(localDate(new Date('2026-12-07T03:30:00Z'))).toBe('2026-12-06');
  });

  it('turns to the next day at midnight in Bogotá', () => {
    expect(localDate(new Date('2026-12-07T05:00:00Z'))).toBe('2026-12-07');
  });
});

describe('dayLabel', () => {
  it('writes a date as the Design does in lists: day, short month and year', () => {
    expect(dayLabel('2026-12-06')).toBe('6-dic-2026');
    expect(dayLabel('2027-01-15')).toBe('15-ene-2027');
  });
});

describe('clockLabel', () => {
  it('writes the Bogotá time as the Design does: 12-hour clock with a. m. or p. m.', () => {
    expect(clockLabel(new Date('2026-12-13T15:42:00Z'))).toBe('10:42 a. m.');
    expect(clockLabel(new Date('2026-12-13T00:15:00Z'))).toBe('7:15 p. m.');
  });

  it('knows noon and midnight', () => {
    expect(clockLabel(new Date('2026-12-13T17:05:00Z'))).toBe('12:05 p. m.');
    expect(clockLabel(new Date('2026-12-13T05:00:00Z'))).toBe('12:00 a. m.');
  });
});

describe('relativeDay and dayHeading', () => {
  it('says Hoy for today and the plain date for any other day', () => {
    expect(relativeDay('2026-12-13', '2026-12-13')).toBe('Hoy, 13-dic-2026');
    expect(relativeDay('2026-12-12', '2026-12-13')).toBe('12-dic-2026');
  });

  it('heads a day of a list in capitals, with Hoy only on today', () => {
    expect(dayHeading('2026-12-13', '2026-12-13')).toBe('HOY · 13-DIC-2026');
    expect(dayHeading('2026-12-05', '2026-12-13')).toBe('5-DIC-2026');
  });
});

describe('longDayLabel', () => {
  it('writes the day with its month in full, as the texts of the church do', () => {
    expect(longDayLabel('2026-12-18')).toBe('18 de diciembre de 2026');
    expect(longDayLabel('2027-02-01')).toBe('1 de febrero de 2027');
  });
});
