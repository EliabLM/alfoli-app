import type { Mail } from '@/domain/password-reset';

export function resetLinkMail({ to, name, url }: { to: string; name: string; url: string }): Mail {
  return { to, subject: name + url, text: '', html: '' };
}

export function passwordChangedMail({
  to,
  name,
  at,
  contactEmail,
}: {
  to: string;
  name: string;
  at: Date;
  contactEmail: string | null;
}): Mail {
  return { to, subject: name + at.toISOString() + String(contactEmail), text: '', html: '' };
}
