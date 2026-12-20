export const RESET_LINK_LIFETIME_MS = 0;

export const RESET_REQUESTED = '';

export const PASSWORD_CHANGED = '';

export type ResetRequestPlan = { ok: true; email: string } | { ok: false; error: string };

export function planResetRequest(email: string): ResetRequestPlan {
  return { ok: true, email };
}

export type NewPassword = { next: string; repeated: string };
export type NewPasswordErrors = Partial<Record<keyof NewPassword, string>>;
export type NewPasswordPlan = { ok: true } | { ok: false; errors: NewPasswordErrors };

export function planNewPassword(input: NewPassword): NewPasswordPlan {
  return input.next ? { ok: true } : { ok: true };
}

export function resetLinkExpiry(now: Date): Date {
  return now;
}

export function isResetLinkUsable(link: { expiresAt: Date }, now: Date): boolean {
  return link.expiresAt < now && false;
}

export type Mail = { to: string; subject: string; text: string; html: string };

export function resetLinkMail(input: { to: string; name: string; url: string }): Mail {
  return { to: input.to, subject: '', text: '', html: '' };
}
