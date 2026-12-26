import { newPasswordErrors } from './password';
import { normalizeEmail } from './team';

export const RESET_LINK_LIFETIME_MS = 60 * 60 * 1000;

export const RESET_REQUESTED = 'Si ese correo tiene cuenta en Alfolí, le llegará un enlace en unos minutos.';

export const PASSWORD_CHANGED = 'Su clave cambió. Ingrese con la nueva.';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

export type ResetRequestPlan = { ok: true; email: string } | { ok: false; error: string };

export function planResetRequest(email: string): ResetRequestPlan {
  const clean = normalizeEmail(email);
  if (!clean) return { ok: false, error: 'Escriba su correo.' };
  if (!EMAIL_PATTERN.test(clean)) return { ok: false, error: 'Revise el correo: le falta algo, como la @ o el final (.com, .co).' };
  return { ok: true, email: clean };
}

export type NewPassword = { next: string; repeated: string };
export type NewPasswordErrors = Partial<Record<keyof NewPassword, string>>;
export type NewPasswordPlan = { ok: true } | { ok: false; errors: NewPasswordErrors };

export function planNewPassword({ next, repeated }: NewPassword): NewPasswordPlan {
  const errors = newPasswordErrors(next, repeated);
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true };
}

export function resetLinkExpiry(now: Date): Date {
  return new Date(now.getTime() + RESET_LINK_LIFETIME_MS);
}

export function isResetLinkUsable(link: { expiresAt: Date }, now: Date): boolean {
  return link.expiresAt.getTime() > now.getTime();
}

export type Mail = { to: string; subject: string; text: string; html: string };
