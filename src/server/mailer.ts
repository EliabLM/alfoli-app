import { appendFileSync } from 'node:fs';
import type { Mail } from '@/domain/password-reset';

export type Mailer = { send(mail: Mail): Promise<void> };

export class MailNotConfiguredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MailNotConfiguredError';
  }
}

export class MailSendError extends Error {
  constructor(readonly status: number) {
    super(`Resend refused the mail with status ${status}`);
    this.name = 'MailSendError';
  }
}

export type MailerDeps = { fetch?: typeof fetch; write?: (line: string) => void };

const RESEND_URL = 'https://api.resend.com/emails';
const SEND_TIMEOUT_MS = 10_000;

function resendMailer(key: string, from: string, send: typeof fetch): Mailer {
  return {
    async send({ to, subject, text, html }) {
      const response = await send(RESEND_URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text, html }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      if (!response.ok) throw new MailSendError(response.status);
    },
  };
}

function logMailer(file: string | undefined, write: (line: string) => void): Mailer {
  return {
    async send({ to, subject, text, html }) {
      const line = `mail_outbox ${JSON.stringify({ to, subject, text, html })}`;
      write(line);
      if (file) appendFileSync(file, `${line}\n`);
    },
  };
}

const unconfigured = (message: string): Mailer => ({
  send: async () => {
    throw new MailNotConfiguredError(message);
  },
});

export function mailerFrom(env: Record<string, string | undefined>, deps: MailerDeps = {}): Mailer {
  const { fetch: send = fetch, write = (line) => console.info(line) } = deps;
  const key = env.RESEND_API_KEY?.trim();
  if (key) {
    const from = env.ALFOLI_MAIL_FROM?.trim();
    if (!from) return unconfigured('Mail is not configured: ALFOLI_MAIL_FROM is missing.');
    return resendMailer(key, from, send);
  }
  const file = env.ALFOLI_MAIL_LOG?.trim() || undefined;
  if (env.NODE_ENV !== 'production' || file) return logMailer(file, write);
  return unconfigured('Mail is not configured: RESEND_API_KEY is missing.');
}

const globalForMailer = globalThis as unknown as { alfoliMailer?: Mailer };

export function getMailer(): Mailer {
  globalForMailer.alfoliMailer ??= mailerFrom(process.env);
  return globalForMailer.alfoliMailer;
}
