'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/server/db';
import { updateChurchDetails } from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

export async function saveChurchDetailsAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/iglesia', async (userId) => {
    const saved = await updateChurchDetails(getDb(), userId, {
      name: text(form, 'name'),
      nit: text(form, 'nit'),
      city: text(form, 'city'),
      address: text(form, 'address'),
      phone: text(form, 'phone'),
      email: text(form, 'email'),
      representative: text(form, 'representative'),
      contact: text(form, 'contact'),
    });
    revalidatePath('/', 'layout');
    return saved;
  });
}
