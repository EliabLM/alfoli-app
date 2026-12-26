import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';

export const MAIL_LOG = join(process.cwd(), '.e2e', 'mail.log');

type LoggedMail = { to: string; subject: string; text: string; html: string };

export function mailsTo(email: string): LoggedMail[] {
  if (!existsSync(MAIL_LOG)) return [];
  return readFileSync(MAIL_LOG, 'utf8')
    .split('\n')
    .filter((line) => line.startsWith('mail_outbox '))
    .map((line) => JSON.parse(line.slice('mail_outbox '.length)) as LoggedMail)
    .filter((mail) => mail.to === email);
}

export async function nextMailTo(email: string, before: number): Promise<LoggedMail> {
  await expect.poll(() => mailsTo(email).length, { timeout: 15_000 }).toBeGreaterThan(before);
  return mailsTo(email).at(-1)!;
}

export function linkIn(mail: LoggedMail): string {
  const match = mail.text.match(/https?:\/\/\S+\/clave-nueva\/[\w-]+/);
  if (!match) throw new Error('the mail has no reset link');
  return new URL(match[0]).pathname;
}
