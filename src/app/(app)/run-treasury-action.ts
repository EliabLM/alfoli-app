import { revalidatePath } from 'next/cache';
import { requireAppAccess } from '@/server/current';
import { TreasuryError } from '@/server/treasury';
import type { FormState } from './form-state';

/** Runs a treasury operation for a form and refreshes the page; a rejection becomes the form's error. */
export async function runTreasuryAction(
  path: string,
  operation: (userId: string) => Promise<unknown>,
): Promise<FormState> {
  // A server action is not covered by the (app) layout: it checks the session
  // and the privacy notice itself (spec #1, story 6).
  const { user } = await requireAppAccess();
  try {
    await operation(user.id);
  } catch (error) {
    if (error instanceof TreasuryError) return { error: error.errors.join(' '), done: 0 };
    throw error;
  }
  revalidatePath(path);
  return { error: null, done: Date.now() };
}
