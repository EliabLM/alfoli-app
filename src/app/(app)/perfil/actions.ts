'use server';

import { headers } from 'next/headers';
import type { PasswordChange, PasswordErrors } from '@/domain/password';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { changePassword } from '@/server/profile';

export type PasswordAnswer = { ok: true } | { ok: false; errors: PasswordErrors };

export async function changePasswordAction(input: PasswordChange): Promise<PasswordAnswer> {
  // A server action is not covered by the (app) layout: it checks the session
  // and the privacy notice itself (spec #1, story 6).
  const { user } = await requireAppAccess();
  const result = await changePassword(
    getDb(),
    { userId: user.id, headers: await headers() },
    { current: String(input.current), next: String(input.next), repeated: String(input.repeated) },
  );
  // The new session cookie is set by Better Auth: it does not cross to the browser here.
  return result.ok ? { ok: true } : result;
}
