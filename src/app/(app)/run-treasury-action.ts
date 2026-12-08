import { revalidatePath } from 'next/cache';
import { requireAppAccess } from '@/server/current';
import { TreasuryError } from '@/server/treasury';
import type { FormState } from './form-state';

/** The messages of the warnings an operation handed back, if any. */
function warningsOf(result: unknown): string[] {
  const warnings = (result as { warnings?: unknown } | null)?.warnings;
  if (!Array.isArray(warnings)) return [];
  return warnings.map((warning) => String((warning as { message?: unknown }).message ?? '')).filter(Boolean);
}

/** The path of the invitation link an operation handed back, if any. */
function linkOf(result: unknown): string | undefined {
  const link = (result as { link?: unknown } | null)?.link;
  return typeof link === 'string' ? link : undefined;
}

/** The id of what an operation saved, if it handed it back. */
function savedIdOf(result: unknown): string | undefined {
  const id = (result as { id?: unknown } | null)?.id;
  return typeof id === 'string' ? id : undefined;
}

/**
 * Runs a treasury operation for a form and refreshes the page; a rejection becomes the form's error.
 * A page with its own loading state refreshes itself (`revalidate: false`): see miembros/members-view.tsx.
 */
export async function runTreasuryAction(
  path: string,
  operation: (userId: string) => Promise<unknown>,
  options?: { revalidate?: boolean },
): Promise<FormState> {
  // A server action is not covered by the (app) layout: it checks the session
  // and the privacy notice itself (spec #1, story 6).
  const { user } = await requireAppAccess();
  let result: unknown;
  try {
    result = await operation(user.id);
  } catch (error) {
    if (error instanceof TreasuryError) return { error: error.errors.join(' '), done: 0 };
    throw error;
  }
  if (options?.revalidate !== false) revalidatePath(path);
  return { error: null, done: Date.now(), warnings: warningsOf(result), link: linkOf(result), savedId: savedIdOf(result) };
}
