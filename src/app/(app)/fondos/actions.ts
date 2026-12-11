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

export type { FormState };

// The screen Fondos has a loading state, so its writes do not revalidate and it
// asks for the list again (see ../miembros/actions.ts).
const run = (operation: (userId: string) => Promise<unknown>) => runTreasuryAction('/fondos', operation, { revalidate: false });

export async function createFundAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    createFund(getDb(), userId, { name: String(form.get('name') ?? ''), openingBalance: String(form.get('openingBalance') ?? '') }),
  );
}

export async function renameFundAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => renameFund(getDb(), userId, String(form.get('fundId')), String(form.get('name') ?? '')));
}

/** «Desactivar» and «Reactivar»; the form sends `operation`. */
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

/** The funds with their balances, for the screen to reload its list after a change. */
export async function loadFundsAction(): Promise<FundsOverview> {
  const { user } = await requireAppAccess();
  return getFundsOverview(getDb(), user.id);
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
