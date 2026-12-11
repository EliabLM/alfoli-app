'use server';

import { getDb } from '@/server/db';
import {
  createFund,
  deleteFund,
  deleteOutflow,
  editOutflow,
  recordOutflow,
  renameFund,
  setFundActive,
  setFundRestricted,
  TreasuryError,
} from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';

export type { FormState };

const run = (operation: (userId: string) => Promise<unknown>) => runTreasuryAction('/fondos', operation);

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

/** The form of an outflow (issue 170): its fund refreshes its ledger. */
const outflowInput = (form: FormData) => ({
  date: String(form.get('date') ?? ''),
  concept: String(form.get('concept') ?? ''),
  amount: String(form.get('amount') ?? ''),
});

const inFund = (form: FormData, operation: (userId: string) => Promise<unknown>) =>
  runTreasuryAction(`/fondos/${String(form.get('fundId') ?? '')}`, operation);

export async function recordOutflowAction(_state: FormState, form: FormData): Promise<FormState> {
  return inFund(form, (userId) => recordOutflow(getDb(), userId, String(form.get('fundId') ?? ''), outflowInput(form)));
}

export async function editOutflowAction(_state: FormState, form: FormData): Promise<FormState> {
  return inFund(form, (userId) => editOutflow(getDb(), userId, String(form.get('outflowId') ?? ''), outflowInput(form)));
}

export async function deleteOutflowAction(_state: FormState, form: FormData): Promise<FormState> {
  return inFund(form, (userId) => deleteOutflow(getDb(), userId, String(form.get('outflowId') ?? '')));
}
