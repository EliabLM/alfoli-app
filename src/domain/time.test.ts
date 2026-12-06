import { describe, expect, it } from 'vitest';
import { localDate } from './time';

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
