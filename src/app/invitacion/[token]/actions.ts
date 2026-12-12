'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from '@/server/auth';
import { getDb } from '@/server/db';
import { acceptInvitation, TreasuryError } from '@/server/treasury';
import { INITIAL_FORM_STATE, type FormState } from '../../(app)/form-state';

export async function acceptInvitationAction(token: string, _state: FormState, form: FormData): Promise<FormState> {
  let email: string;
  const password = String(form.get('password') ?? '');
  try {
    ({ email } = await acceptInvitation(getDb(), token, { name: String(form.get('name') ?? ''), password }));
  } catch (error) {
    if (error instanceof TreasuryError) return { ...INITIAL_FORM_STATE, error: error.errors.join(' ') };
    throw error;
  }
  try {
    await auth.api.signInEmail({ body: { email, password }, headers: await headers() });
  } catch {
    redirect('/login');
  }
  redirect('/');
}
