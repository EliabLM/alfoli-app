'use server';

import { getDb } from '@/server/db';
import { recordExpense, recordIncome } from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

export async function recordIncomeAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/libro', (userId) =>
    recordIncome(getDb(), userId, {
      date: text(form, 'date'),
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      fundId: text(form, 'fundId'),
      channel: text(form, 'channel'),
      memberId: text(form, 'memberId'),
    }),
  );
}

export async function recordExpenseAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/libro', (userId) =>
    recordExpense(getDb(), userId, {
      date: text(form, 'date'),
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      fundId: text(form, 'fundId'),
      channel: text(form, 'channel'),
      ministryId: text(form, 'ministryId'),
      lineItemId: text(form, 'lineItemId'),
      relatedParty: form.get('relatedParty') === 'on',
    }),
  );
}
