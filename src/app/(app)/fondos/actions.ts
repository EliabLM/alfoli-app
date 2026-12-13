'use server';

import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import type { FundsOverview } from '@/domain/fund-ledger';
import {
  createFund,
  deleteOutflow,
  editOutflow,
  getFundsOverview,
  recordOutflow,
  renameFund,
  setFundActive,
  TreasuryError,
} from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';
import type { PagesRequest } from '../use-pages';
import { loadFundBook, type FundBook } from './[id]/load-fund-book';

export type { FormState };

const run = (operation: (userId: string) => Promise<unknown>) => runTreasuryAction('/fondos', operation, { revalidate: false });

export async function createFundAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    createFund(getDb(), userId, { name: String(form.get('name') ?? ''), openingBalance: String(form.get('openingBalance') ?? '') }),
  );
}

export async function renameFundAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => renameFund(getDb(), userId, String(form.get('fundId')), String(form.get('name') ?? '')));
}

export async function changeFundAction(_state: FormState, form: FormData): Promise<FormState> {
  const fundId = String(form.get('fundId'));
  return run((userId) => {
    switch (form.get('operation')) {
      case 'activate':
        return setFundActive(getDb(), userId, fundId, true);
      case 'deactivate':
        return setFundActive(getDb(), userId, fundId, false);
      default:
        throw new TreasuryError(['Operación desconocida.']);
    }
  });
}

export async function loadFundsAction(): Promise<FundsOverview> {
  const { user } = await requireAppAccess();
  return getFundsOverview(getDb(), user.id);
}

const outflowInput = (form: FormData) => ({
  date: String(form.get('date') ?? ''),
  concept: String(form.get('concept') ?? ''),
  amount: String(form.get('amount') ?? ''),
});

export async function loadFundLedgerAction(fundId: string, request: PagesRequest): Promise<FundBook> {
  const { user } = await requireAppAccess();
  const book = await loadFundBook(user.id, fundId, request);
  if (!book) throw new Error('Fund ledger not found');
  return book;
}

export async function recordOutflowAction(_state: FormState, form: FormData): Promise<FormState> {
  const fundId = String(form.get('fundId') ?? '');
  const submissionId = String(form.get('submissionId') ?? '');
  return run((userId) => recordOutflow(getDb(), userId, fundId, { ...outflowInput(form), submissionId }));
}

export async function editOutflowAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => editOutflow(getDb(), userId, String(form.get('outflowId') ?? ''), outflowInput(form)));
}

export async function deleteOutflowAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => deleteOutflow(getDb(), userId, String(form.get('outflowId') ?? '')));
}
