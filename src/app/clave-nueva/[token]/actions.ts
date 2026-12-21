'use server';

import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { getDb } from '@/server/db';
import { alfoliContact } from '@/server/legal-contact';
import { getMailer } from '@/server/mailer';
import { resetPassword } from '@/server/password-reset';
import { NotAllowedError } from '@/server/treasury';
import type { FormState } from '../../(app)/form-state';

export async function resetPasswordAction(_state: FormState, form: FormData): Promise<FormState> {
  const text = (name: string) => String(form.get(name) ?? '');
  let answer: Awaited<ReturnType<typeof resetPassword>>;
  try {
    answer = await resetPassword(getDb(), { token: text('token'), next: text('next'), repeated: text('repeated') }, new Date(), {
      mailer: getMailer(),
      contactEmail: alfoliContact().email,
      defer: (task) => after(task),
    });
  } catch (error) {
    if (error instanceof NotAllowedError) return { error: error.message, done: 0 };
    throw error;
  }
  if (answer.ok) redirect('/login?clave=nueva');
  if ('unusable' in answer) return { error: 'Este enlace ya no sirve.', done: 0, fields: { link: 'unusable' } };
  return { error: Object.values(answer.errors).join(' '), done: 0, fields: answer.errors };
}
