'use server';

import { getDb } from '@/server/db';
import {
  deleteEntry,
  editEntry,
  recordChannelTransfer,
  recordExpense,
  recordFundTransfer,
  recordIncome,
} from '@/server/treasury';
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

export async function recordFundTransferAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/libro', (userId) =>
    recordFundTransfer(getDb(), userId, {
      date: text(form, 'date'),
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      fromFundId: text(form, 'fromFundId'),
      toFundId: text(form, 'toFundId'),
      channel: text(form, 'channel'),
    }),
  );
}

export async function recordChannelTransferAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/libro', (userId) =>
    recordChannelTransfer(getDb(), userId, {
      date: text(form, 'date'),
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      fundId: text(form, 'fundId'),
      fromChannel: text(form, 'fromChannel'),
      toChannel: text(form, 'toChannel'),
    }),
  );
}

/** The edit form and the delete button carry the entry in a hidden field; the service looks it up in the church of the user. */
export async function editEntryAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/libro', (userId) =>
    editEntry(getDb(), userId, text(form, 'entryId'), {
      date: text(form, 'date'),
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      fundId: text(form, 'fundId'),
      channel: text(form, 'channel'),
      memberId: text(form, 'memberId'),
      ministryId: text(form, 'ministryId'),
      lineItemId: text(form, 'lineItemId'),
      relatedParty: form.get('relatedParty') === 'on',
    }),
  );
}

export async function deleteEntryAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/libro', (userId) => deleteEntry(getDb(), userId, text(form, 'entryId')));
}
