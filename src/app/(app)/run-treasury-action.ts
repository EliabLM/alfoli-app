import { revalidatePath } from 'next/cache';
import { requireAppAccess } from '@/server/current';
import { EarlierSubmissionError, TreasuryError } from '@/server/treasury';
import type { FormState } from './form-state';

function warningsOf(result: unknown): string[] {
  const warnings = (result as { warnings?: unknown } | null)?.warnings;
  if (!Array.isArray(warnings)) return [];
  return warnings.map((warning) => String((warning as { message?: unknown }).message ?? '')).filter(Boolean);
}

function linkOf(result: unknown): string | undefined {
  const link = (result as { link?: unknown } | null)?.link;
  return typeof link === 'string' ? link : undefined;
}

function savedIdOf(result: unknown): string | undefined {
  const id = (result as { id?: unknown } | null)?.id;
  return typeof id === 'string' ? id : undefined;
}

export async function runTreasuryAction(
  path: string,
  operation: (userId: string) => Promise<unknown>,
  options?: { revalidate?: boolean },
): Promise<FormState> {
  const { user } = await requireAppAccess();
  let result: unknown;
  try {
    result = await operation(user.id);
  } catch (error) {
    if (error instanceof TreasuryError) {
      const earlier = error instanceof EarlierSubmissionError && { earlier: true };
      return { error: error.errors.join(' '), done: 0, ...earlier };
    }
    throw error;
  }
  if (options?.revalidate !== false) revalidatePath(path);
  return { error: null, done: Date.now(), warnings: warningsOf(result), link: linkOf(result), savedId: savedIdOf(result) };
}
