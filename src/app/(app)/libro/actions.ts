'use server';

import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import {
  deleteEntry,
  editEntry,
  recordAccountTransfer,
  recordExpense,
  recordIncome,
  reverseEntry,
} from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';
import type { PagesRequest } from '../use-pages';
import { loadBook, type LedgerBook } from './load-book';

const run = (operation: (userId: string) => Promise<unknown>) => runTreasuryAction('/libro', operation, { revalidate: false });

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

export async function recordIncomeAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    recordIncome(getDb(), userId, {
      submissionId: text(form, 'submissionId'),
      date: text(form, 'date'),
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      fundId: text(form, 'fundId'),
      incomeClass: text(form, 'incomeClass'),
      accountId: text(form, 'accountId'),
      memberId: text(form, 'memberId'),
      anonymous: form.get('anonymous') === 'on',
    }),
  );
}

export async function recordExpenseAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    recordExpense(getDb(), userId, {
      submissionId: text(form, 'submissionId'),
      date: text(form, 'date'),
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      fundId: text(form, 'fundId'),
      accountId: text(form, 'accountId'),
      ministryId: text(form, 'ministryId'),
      lineItemId: text(form, 'lineItemId'),
      relatedParty: form.get('relatedParty') === 'on',
    }),
  );
}

export async function recordAccountTransferAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    recordAccountTransfer(getDb(), userId, {
      submissionId: text(form, 'submissionId'),
      date: text(form, 'date'),
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      fundId: text(form, 'fundId'),
      fromAccountId: text(form, 'fromAccountId'),
      toAccountId: text(form, 'toAccountId'),
    }),
  );
}

export async function editEntryAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    editEntry(getDb(), userId, text(form, 'entryId'), {
      date: text(form, 'date'),
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      fundId: text(form, 'fundId'),
      incomeClass: text(form, 'incomeClass'),
      accountId: text(form, 'accountId'),
      memberId: text(form, 'memberId'),
      anonymous: form.get('anonymous') === 'on',
      ministryId: text(form, 'ministryId'),
      lineItemId: text(form, 'lineItemId'),
      relatedParty: form.get('relatedParty') === 'on',
    }),
  );
}

export async function deleteEntryAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => deleteEntry(getDb(), userId, text(form, 'entryId')));
}

export async function reverseEntryAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => reverseEntry(getDb(), userId, text(form, 'entryId'), { reason: text(form, 'reason') }));
}

export async function loadLedgerAction(request: PagesRequest): Promise<LedgerBook> {
  const { user } = await requireAppAccess();
  return loadBook(user.id, request);
}
