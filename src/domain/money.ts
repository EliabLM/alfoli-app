/**
 * Money of the books (AGENTS.md): never a float. The domain counts in
 * centavos as `bigint`; the database keeps Decimal(14,2), which travels as
 * text. The treasurer writes whole pesos with thousands separators.
 */

import type { Rejection } from './funds';

/** An amount in centavos. */
export type Cents = bigint;

const CENTS_PER_PESO = 100n;

/** The most a Decimal(14,2) column holds, in whole pesos. */
export const MAX_PESOS = 999_999_999_999n;

/** Digits, optionally grouped in threes with dots: 150000 or 150.000. */
const WHOLE_PESOS = /^(\d+|\d{1,3}(\.\d{3})+)$/;

/**
 * Reads what the treasurer typed: whole pesos, with or without thousands separators.
 * A movement is never zero; the real money of an account can be (`allowZero`).
 */
export function parsePesos(text: string, options: { allowZero?: boolean } = {}): { ok: true; cents: Cents } | Rejection {
  const cleaned = text.replace(/[\s$]/g, '');
  if (!cleaned) return { ok: false, errors: ['Falta el monto.'] };
  if (!WHOLE_PESOS.test(cleaned)) return { ok: false, errors: ['El monto debe ser en pesos enteros, como 150.000.'] };
  const pesos = BigInt(cleaned.replace(/\./g, ''));
  if (pesos === 0n && !options.allowZero) return { ok: false, errors: ['El monto debe ser mayor que cero.'] };
  if (pesos > MAX_PESOS) return { ok: false, errors: [`El monto no puede pasar de ${formatPesos(MAX_PESOS * CENTS_PER_PESO)}.`] };
  return { ok: true, cents: pesos * CENTS_PER_PESO };
}

/** Groups the digits of whole pesos in threes with dots: 1234567 → 1.234.567. */
function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Pesos as every screen shows them: $1.250.000, whole pesos, a true minus sign (−$80.000) when negative.
 * It truncates the centavos (150_050n → $1.500): the UI only takes whole pesos, but the column holds centavos.
 */
export function formatPesos(cents: Cents): string {
  const sign = cents < 0n ? '\u2212' : '';
  const absolute = cents < 0n ? -cents : cents;
  return `${sign}$${group((absolute / CENTS_PER_PESO).toString())}`;
}

/** A short total so that six of them fit a phone: «$1,5 M», «$500 mil», «−$13 mil». Rounded, for the eye only. */
export function shortPesos(cents: Cents): string {
  const pesos = cents / CENTS_PER_PESO;
  if (pesos === 0n) return '$0';
  const sign = pesos < 0n ? '\u2212' : '';
  const absolute = pesos < 0n ? -pesos : pesos;
  if (absolute >= 1_000_000n) {
    const tenths = (absolute + 50_000n) / 100_000n;
    return `${sign}$${tenths / 10n}${tenths % 10n === 0n ? '' : `,${tenths % 10n}`} M`;
  }
  if (absolute >= 1_000n) return `${sign}$${(absolute + 500n) / 1_000n} mil`;
  return `${sign}$${absolute}`;
}

/** Regroups an amount while the treasurer types it, keeping only the digits. */
export function groupPesos(text: string, options: { allowZero?: boolean } = {}): string {
  const typed = text.replace(/\D/g, '');
  const digits = typed.replace(/^0+/, '');
  if (options.allowZero && typed && !digits) return '0';
  return group(digits);
}

/** Centavos of a Decimal(14,2) written as text ("1234567.00"). */
export function centsFromDecimal(text: string): Cents {
  const negative = text.startsWith('-');
  const [pesos, fraction = ''] = (negative ? text.slice(1) : text).split('.');
  const cents = BigInt(pesos) * CENTS_PER_PESO + BigInt(fraction.padEnd(2, '0').slice(0, 2));
  return negative ? -cents : cents;
}

/** A Decimal(14,2) as text, for the database. */
export function decimalFromCents(cents: Cents): string {
  const sign = cents < 0n ? '-' : '';
  const absolute = cents < 0n ? -cents : cents;
  return `${sign}${absolute / CENTS_PER_PESO}.${(absolute % CENTS_PER_PESO).toString().padStart(2, '0')}`;
}
