import { describe, expect, it } from 'vitest';
import { dayLabel, localDate } from './time';

// Unit tests run with TZ=UTC (vitest.config.ts), so these prove the result
// does not depend on the server's time zone.
describe('localDate', () => {
  it('gives the Bogotá date of an instant that is already tomorrow in UTC', () => {
    // 10:30 p. m. of December 6 in Bogotá (UTC-5).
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
