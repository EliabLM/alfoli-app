import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from './church';

/**
 * The rule of a change of password (spec #79, stories 11 and 12). Pure: no
 * database or framework, so the form and the service ask the same. Whether the
 * current password is right only the server knows.
 */

export type PasswordChange = { current: string; next: string; repeated: string };
/** One message per field that is wrong. */
export type PasswordErrors = Partial<Record<keyof PasswordChange, string>>;
export type PasswordChangeResult = { ok: true } | { ok: false; errors: PasswordErrors };

export const WRONG_CURRENT_PASSWORD = 'La clave actual no es correcta.';

/** A new password may be the same as the current one. */
export function planPasswordChange({ current, next, repeated }: PasswordChange): PasswordChangeResult {
  const errors: PasswordErrors = {};
  if (!current) errors.current = 'Escriba su clave actual.';
  if (next.length < MIN_PASSWORD_LENGTH) {
    errors.next = `La clave nueva debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  } else if (next.length > MAX_PASSWORD_LENGTH) {
    errors.next = `La clave nueva puede tener hasta ${MAX_PASSWORD_LENGTH} caracteres.`;
  }
  if (repeated !== next) errors.repeated = 'Las dos claves nuevas no son iguales.';
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true };
}
