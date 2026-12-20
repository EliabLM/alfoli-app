import type { Mail } from '@/domain/password-reset';

export type Mailer = { send(mail: Mail): Promise<void> };

export class MailNotConfiguredError extends Error {}

export class MailSendError extends Error {}

export type MailerDeps = { fetch?: typeof fetch; write?: (line: string) => void };

export function mailerFrom(env: Record<string, string | undefined>, deps: MailerDeps = {}): Mailer {
  return { send: async () => void [env, deps] };
}
