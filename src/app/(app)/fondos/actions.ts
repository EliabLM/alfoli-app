'use server';

import { revalidatePath } from 'next/cache';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { createFund, deleteFund, renameFund, setFundActive, setFundRestricted, TreasuryError } from '@/server/treasury';

/** What a fund form shows after submitting: null error means it went through. */
export type FormState = { error: string | null; done: number };

async function run(operation: (userId: string) => Promise<unknown>): Promise<FormState> {
  // A server action is not covered by the (app) layout: it checks the session
  // and the privacy notice itself (spec #1, story 6).
  const { user } = await requireAppAccess();
  try {
    await operation(user.id);
  } catch (error) {
    if (error instanceof TreasuryError) return { error: error.errors.join(' '), done: 0 };
    throw error;
  }
  revalidatePath('/fondos');
  return { error: null, done: Date.now() };
}

export async function createFundAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    createFund(getDb(), userId, { name: String(form.get('name') ?? ''), restricted: form.get('restricted') === 'on' }),
  );
}

export async function renameFundAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => renameFund(getDb(), userId, String(form.get('fundId')), String(form.get('name') ?? '')));
}

/** Buttons on a fund's row; the pressed one sends `operation`. */
export async function changeFundAction(_state: FormState, form: FormData): Promise<FormState> {
  const fundId = String(form.get('fundId'));
  return run((userId) => {
    switch (form.get('operation')) {
      case 'activate':
        return setFundActive(getDb(), userId, fundId, true);
      case 'deactivate':
        return setFundActive(getDb(), userId, fundId, false);
      case 'restrict':
        return setFundRestricted(getDb(), userId, fundId, true);
      case 'unrestrict':
        return setFundRestricted(getDb(), userId, fundId, false);
      case 'delete':
        return deleteFund(getDb(), userId, fundId);
      default:
        throw new TreasuryError(['Operación desconocida.']);
    }
  });
}
