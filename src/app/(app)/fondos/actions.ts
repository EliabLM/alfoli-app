'use server';

import { revalidatePath } from 'next/cache';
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

const inFund = (form: FormData, operation: (userId: string) => Promise<unknown>) =>
  runTreasuryAction(`/fondos/${String(form.get('fundId') ?? '')}`, operation);

export async function recordOutflowAction(_state: FormState, form: FormData): Promise<FormState> {
  const fundId = String(form.get('fundId') ?? '');
  const submissionId = String(form.get('submissionId') ?? '');
  const state = await inFund(form, (userId) => recordOutflow(getDb(), userId, fundId, { ...outflowInput(form), submissionId }));
  if (state.earlier) revalidatePath(`/fondos/${fundId}`);
  return state;
}

export async function editOutflowAction(_state: FormState, form: FormData): Promise<FormState> {
  return inFund(form, (userId) => editOutflow(getDb(), userId, String(form.get('outflowId') ?? ''), outflowInput(form)));
}

export async function deleteOutflowAction(_state: FormState, form: FormData): Promise<FormState> {
  return inFund(form, (userId) => deleteOutflow(getDb(), userId, String(form.get('outflowId') ?? '')));
}
