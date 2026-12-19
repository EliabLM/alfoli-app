import { describe, expect, it } from 'vitest';
import { purgeIsDue, reactivationIsOpen, withdrawalNotice } from './church-withdrawal';

const WITHDRAWN_AT = new Date('2027-01-15T15:00:00-05:00');

describe('the 30 days after a withdrawal', () => {
  it('keeps the purge closed and the reactivation open the day before the purge date', () => {
    const now = new Date('2027-02-13T23:59:00-05:00');

    expect(purgeIsDue(WITHDRAWN_AT, now)).toBe(false);
    expect(reactivationIsOpen(WITHDRAWN_AT, now)).toBe(true);
  });

  it('opens the purge and closes the reactivation when the purge date begins in Bogotá', () => {
    const now = new Date('2027-02-14T00:00:00-05:00');

    expect(purgeIsDue(WITHDRAWN_AT, now)).toBe(true);
    expect(reactivationIsOpen(WITHDRAWN_AT, now)).toBe(false);
  });

  it('counts the withdrawal day by the Bogotá calendar, not by UTC', () => {
    const lateAtNight = new Date('2027-01-15T22:30:00-05:00');

    expect(purgeIsDue(lateAtNight, new Date('2027-02-13T20:00:00-05:00'))).toBe(false);
    expect(purgeIsDue(lateAtNight, new Date('2027-02-14T00:30:00-05:00'))).toBe(true);
  });

  it('is open for the reactivation on the same day of the withdrawal', () => {
    expect(reactivationIsOpen(WITHDRAWN_AT, new Date('2027-01-15T16:00:00-05:00'))).toBe(true);
    expect(purgeIsDue(WITHDRAWN_AT, new Date('2027-01-15T16:00:00-05:00'))).toBe(false);
  });
});

describe('the notice when someone from a withdrawn church signs in', () => {
  it('says the church no longer uses Alfolí and the day its data is deleted', () => {
    expect(withdrawalNotice('Iglesia Monte de Prueba', WITHDRAWN_AT)).toBe(
      'Iglesia Monte de Prueba ya no usa Alfolí. Sus datos se borran el 14 de febrero de 2027.',
    );
  });
});
