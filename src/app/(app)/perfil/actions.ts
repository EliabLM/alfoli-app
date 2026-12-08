'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import type { PasswordChange } from '@/domain/password';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { changeName, changePassword, type NameResult, type PasswordResult } from '@/server/profile';

export type PasswordAnswer = PasswordResult;
export type NameAnswer = NameResult;

export async function changeNameAction(name: string): Promise<NameAnswer> {
  const { user } = await requireAppAccess();
  const result = await changeName(getDb(), user.id, String(name));
  // The name is in the side menu, in Más and in every list that says who: all of them are drawn again.
  if (result.ok) revalidatePath('/', 'layout');
  return result;
}

export async function changePasswordAction(input: PasswordChange): Promise<PasswordAnswer> {
  // A server action is not covered by the (app) layout: it checks the session
  // and the privacy notice itself (spec #1, story 6).
  const { user } = await requireAppAccess();
  return changePassword(
    getDb(),
    { userId: user.id, headers: await headers() },
    { current: String(input.current), next: String(input.next), repeated: String(input.repeated) },
  );
}
