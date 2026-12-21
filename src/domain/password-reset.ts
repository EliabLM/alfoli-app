import { newPasswordErrors } from './password';
import { normalizeEmail } from './team';
import { clockLabel, localDate, longDayLabel } from './time';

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

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function greeting(name: string): string {
  const first = name.trim().split(/\s+/)[0];
  return first ? `Hola, ${first}.` : 'Hola.';
}

export function resetLinkMail({ to, name, url }: { to: string; name: string; url: string }): Mail {
  const hello = greeting(name);
  const opening = 'Alguien pidió cambiar la clave de su cuenta en Alfolí. Si fue usted, abra este enlace en la próxima hora:';
  const closing = 'Si no lo pidió, ignore este correo: su clave sigue igual.';
  return {
    to,
    subject: 'Ponga una clave nueva en Alfolí',
    text: `${hello} ${opening}\n\nPoner clave nueva: ${url}\n\n${closing}`,
    html: [
      `<p>${escapeHtml(hello)} ${opening}</p>`,
      `<p><a href="${escapeHtml(url)}">Poner clave nueva</a></p>`,
      `<p>${closing}</p>`,
    ].join('\n'),
  };
}

export function passwordChangedMail({ to, name, at, contactEmail }: { to: string; name: string; at: Date; contactEmail: string | null }): Mail {
  const time = clockLabel(at);
  const article = time.startsWith('1:') ? 'a la' : 'a las';
  const notice =
    `${greeting(name)} La clave de su cuenta en Alfolí cambió el ${longDayLabel(localDate(at))} ${article} ${time} (hora de Colombia) ` +
    'y se cerraron sus sesiones abiertas.';
  const text = contactEmail ? `${notice} Si no fue usted, escriba a ${contactEmail}.` : notice;
  return { to, subject: 'Su clave de Alfolí cambió', text, html: `<p>${escapeHtml(text)}</p>` };
}
