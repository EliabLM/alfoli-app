import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from './church';

export type PasswordChange = { current: string; next: string; repeated: string };
export type PasswordErrors = Partial<Record<keyof PasswordChange, string>>;
export type PasswordChangeResult = { ok: true } | { ok: false; errors: PasswordErrors };

export const WRONG_CURRENT_PASSWORD = 'La clave actual no es correcta.';

export function planPasswordChange({ current, next, repeated }: PasswordChange): PasswordChangeResult {
  const errors: PasswordErrors = {};
  if (!current) errors.current = 'Escriba su clave actual.';
  Object.assign(errors, newPasswordErrors(next, repeated));
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true };
}

export function newPasswordErrors(next: string, repeated: string): Pick<PasswordErrors, 'next' | 'repeated'> {
  const errors: Pick<PasswordErrors, 'next' | 'repeated'> = {};
  if (next.length < MIN_PASSWORD_LENGTH) {
    errors.next = `La clave nueva debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  } else if (next.length > MAX_PASSWORD_LENGTH) {
    errors.next = `La clave nueva puede tener hasta ${MAX_PASSWORD_LENGTH} caracteres.`;
  }
  if (repeated !== next) errors.repeated = 'Las dos claves nuevas no son iguales.';
  return errors;
}
