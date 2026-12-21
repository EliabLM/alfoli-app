'use server';

import { headers } from 'next/headers';
import { after } from 'next/server';
import { clientIp } from '@/server/attempt-limit';
import { getDb } from '@/server/db';
import { getMailer } from '@/server/mailer';
import { requestPasswordReset } from '@/server/password-reset';
import { parseTrustedProxies } from '@/server/trusted-proxies';
import { NotAllowedError } from '@/server/treasury';
import type { FormState } from '../(app)/form-state';

export async function requestResetAction(_state: FormState, form: FormData): Promise<FormState> {
  try {
    const answer = await requestPasswordReset(getDb(), String(form.get('email') ?? ''), {
      mailer: getMailer(),
      appUrl: process.env.BETTER_AUTH_URL ?? '',
      ip: clientIp(await headers(), parseTrustedProxies(process.env.AUTH_TRUSTED_PROXIES)),
      defer: (task) => after(task),
    });
    if (!answer.ok) return { error: answer.error, done: 0, fields: { email: answer.error } };
    return { error: null, done: 1 };
  } catch (error) {
    if (error instanceof NotAllowedError) return { error: error.message, done: 0 };
    throw error;
  }
}
