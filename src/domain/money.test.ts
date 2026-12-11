import { describe, expect, it } from 'vitest';
import { centsFromDecimal, decimalFromCents, formatPesos, groupPesos, shortPesos, parsePesos } from './money';

describe('parsePesos', () => {
  it('reads whole pesos written with thousands separators, exactly', () => {
    expect(parsePesos('1.234.567')).toEqual({ ok: true, cents: 123_456_700n });
  });

  it('reads pesos written without separators, with spaces or a peso sign', () => {
    expect(parsePesos('50000')).toEqual({ ok: true, cents: 5_000_000n });
    expect(parsePesos(' $ 150.000 ')).toEqual({ ok: true, cents: 15_000_000n });
  });

  it('keeps a huge amount exact, where a float would round it', () => {
    expect(parsePesos('999.999.999.999')).toEqual({ ok: true, cents: 99_999_999_999_900n });
  });

  it('rejects an empty amount', () => {
    expect(parsePesos('  ')).toEqual({ ok: false, errors: ['Falta el monto.'] });
  });

  it('rejects letters, decimals and misplaced separators', () => {
    for (const text of ['abc', '12,50', '1.5', '1.23.456', '-5000', '10.000.']) {
      expect(parsePesos(text)).toEqual({
        ok: false,
        errors: ['El monto debe ser en pesos enteros, como 150.000.'],
      });
    }
  });

  it('rejects zero', () => {
    expect(parsePesos('0')).toEqual({ ok: false, errors: ['El monto debe ser mayor que cero.'] });
  });

  it('rejects more than fits in the books (999.999.999.999 pesos)', () => {
    expect(parsePesos('1.000.000.000.000')).toEqual({
      ok: false,
      errors: ['El monto no puede pasar de $999.999.999.999.'],
    });
  });
});

describe('formatPesos', () => {
  it('writes pesos with a peso sign and thousands separators, like $1.250.000', () => {
    expect(formatPesos(123_456_700n)).toBe('$1.234.567');
    expect(formatPesos(125_000_000n)).toBe('$1.250.000');
    expect(formatPesos(0n)).toBe('$0');
    expect(formatPesos(50_000n)).toBe('$500');
  });

  it('never writes decimals', () => {
    expect(formatPesos(150_050n)).toBe('$1.500');
  });

  it('writes a negative balance with a minus sign before the peso sign', () => {
    expect(formatPesos(-2_500_000n)).toBe('\u2212$25.000');
    expect(formatPesos(-8_000_000n)).toBe('\u2212$80.000');
  });
});

describe('shortPesos (issue 242)', () => {
  it('abbreviates thousands and millions, rounded, for the eye only', () => {
    expect(shortPesos(50_000_000n)).toBe('$500 mil');
    expect(shortPesos(100_000_000n)).toBe('$1 M');
    expect(shortPesos(149_200_000n)).toBe('$1,5 M');
    expect(shortPesos(123_456_700_000n)).toBe('$1234,6 M');
  });

  it('writes small amounts and zero in full', () => {
    expect(shortPesos(0n)).toBe('$0');
    expect(shortPesos(85_000n)).toBe('$850');
  });

  it('abbreviates negatives too, with the true minus sign', () => {
    expect(shortPesos(-1_333_300n)).toBe('\u2212$13 mil');
    expect(shortPesos(-252_500n)).toBe('\u2212$3 mil');
    expect(shortPesos(-25_000_000n)).toBe('\u2212$250 mil');
    expect(shortPesos(-150_000_000n)).toBe('\u2212$1,5 M');
    expect(shortPesos(-85_000n)).toBe('\u2212$850');
  });

  it('never has a negative zero', () => {
    expect(shortPesos(-40n)).toBe('$0');
  });
});

describe('groupPesos', () => {
  it('regroups what the treasurer types, keeping only the digits', () => {
    expect(groupPesos('1234567')).toBe('1.234.567');
    expect(groupPesos('1.2345')).toBe('12.345');
    expect(groupPesos('$ 5000a')).toBe('5.000');
    expect(groupPesos('')).toBe('');
    expect(groupPesos('007')).toBe('7');
  });
});

describe('the database Decimal(14,2) as text', () => {
  it('turns into centavos and back without losing a peso', () => {
    expect(centsFromDecimal('1234567.00')).toBe(123_456_700n);
    expect(centsFromDecimal('0.5')).toBe(50n);
    expect(centsFromDecimal('15')).toBe(1_500n);
    expect(centsFromDecimal('-25000.75')).toBe(-2_500_075n);
    expect(decimalFromCents(123_456_700n)).toBe('1234567.00');
    expect(decimalFromCents(5n)).toBe('0.05');
  });
});

describe('real money can be zero', () => {
  it('parses zero only when asked', () => {
    expect(parsePesos('0', { allowZero: true })).toEqual({ ok: true, cents: 0n });
    expect(parsePesos('0')).toEqual({ ok: false, errors: ['El monto debe ser mayor que cero.'] });
  });

  it('keeps a typed zero only when asked', () => {
    expect(groupPesos('0', { allowZero: true })).toBe('0');
    expect(groupPesos('00', { allowZero: true })).toBe('0');
    expect(groupPesos('05000', { allowZero: true })).toBe('5.000');
    expect(groupPesos('', { allowZero: true })).toBe('');
    expect(groupPesos('0')).toBe('');
  });
});
