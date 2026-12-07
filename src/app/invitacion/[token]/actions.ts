'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from '@/server/auth';
import { getDb } from '@/server/db';
import { acceptInvitation, TreasuryError } from '@/server/treasury';
import { INITIAL_FORM_STATE, type FormState } from '../../(app)/form-state';

/**
 * The pastor creates their clave from the link and goes in (spec #1, story 4).
 * There is no session yet: the token of the link is what authorizes it, and
 * the service checks it. Afterwards the new user signs in like anyone else.
 */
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
    // The account exists: if the session could not start, the login page is the way in.
    redirect('/login');
  }
  redirect('/');
}
