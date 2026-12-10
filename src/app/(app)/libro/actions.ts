'use server';

import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import {
  deleteEntry,
  editEntry,
  getLedger,
  recordAccountTransfer,
  recordExpense,
  recordFundTransfer,
  recordIncome,
  reverseEntry,
} from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';
import type { LedgerBook } from './ledger-view';

// The book has a loading state (loading.tsx). A server refresh after a write
// (revalidatePath or router.refresh) went through its Suspense boundary and
// left the panel stuck on "Guardando…" or the new entry missing, so the writes
// do not revalidate: the screen asks for the book again with loadLedgerAction,
// and the edit screen goes back to the book, which loads fresh.
const run = (operation: (userId: string) => Promise<unknown>) => runTreasuryAction('/libro', operation, { revalidate: false });

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

export async function recordIncomeAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    recordIncome(getDb(), userId, {
      date: text(form, 'date'),
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      fundId: text(form, 'fundId'),
      // Diezmo or Ofrenda, chosen where the fund is (issue 162).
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

export async function recordFundTransferAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    recordFundTransfer(getDb(), userId, {
      date: text(form, 'date'),
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      fromFundId: text(form, 'fromFundId'),
      toFundId: text(form, 'toFundId'),
      accountId: text(form, 'accountId'),
    }),
  );
}

export async function recordAccountTransferAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    recordAccountTransfer(getDb(), userId, {
      date: text(form, 'date'),
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      fundId: text(form, 'fundId'),
      fromAccountId: text(form, 'fromAccountId'),
      toAccountId: text(form, 'toAccountId'),
    }),
  );
}

/** The edit form and the delete button carry the entry in a hidden field; the service looks it up in the church of the user. */
export async function editEntryAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    editEntry(getDb(), userId, text(form, 'entryId'), {
      date: text(form, 'date'),
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      fundId: text(form, 'fundId'),
      // Diezmo or Ofrenda, chosen where the fund is (issue 162).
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

/** The book of the church, for the screen to load it again after a change. */
export async function loadLedgerAction(): Promise<LedgerBook> {
  const { user } = await requireAppAccess();
  return getLedger(getDb(), user.id);
}
