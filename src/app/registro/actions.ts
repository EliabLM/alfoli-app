'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { signupSummary, TOO_MANY_ATTEMPTS_MESSAGE } from '@/domain/church-signup';
import { LEGAL_TEXT_TYPES } from '@/domain/legal-texts';
import { clientIp } from '@/server/attempt-limit';
import { auth } from '@/server/auth';
import { registerChurch, SignupError, TooManyAttemptsError } from '@/server/church-signup';
import { getDb } from '@/server/db';
import { parseTrustedProxies } from '@/server/trusted-proxies';
import { TreasuryError } from '@/server/treasury';
import type { FormState } from '../(app)/form-state';

export async function registerChurchAction(_state: FormState, form: FormData): Promise<FormState> {
  const text = (name: string) => String(form.get(name) ?? '');
  const marked = form.getAll('text');
  const password = text('password');
  const requestHeaders = await headers();
  let email: string;
  try {
    ({ email } = await registerChurch(
      getDb(),
      {
        church: {
          name: text('churchName'),
          nit: text('nit'),
          city: text('city'),
          address: text('address'),
          phone: text('phone'),
          email: text('churchEmail'),
          representative: text('representative'),
        },
        treasurer: { name: text('name'), email: text('email'), password },
        accepted: LEGAL_TEXT_TYPES.filter((type) => marked.includes(type)),
      },
      { ip: clientIp(requestHeaders, parseTrustedProxies(process.env.AUTH_TRUSTED_PROXIES)) },
    ));
  } catch (error) {
    if (error instanceof SignupError) return { error: signupSummary(error.errors, error.fields), done: 0, fields: error.fields };
    if (error instanceof TooManyAttemptsError) return { error: TOO_MANY_ATTEMPTS_MESSAGE, done: 0 };
    if (error instanceof TreasuryError) return { error: error.errors.join(' '), done: 0 };
    throw error;
  }
  try {
    await auth.api.signInEmail({ body: { email, password }, headers: requestHeaders });
  } catch {
    redirect('/login');
  }
  redirect('/');
}
