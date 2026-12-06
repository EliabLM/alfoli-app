'use server';

import { getDb } from '@/server/db';
import { createFund, deleteFund, renameFund, setFundActive, setFundRestricted, TreasuryError } from '@/server/treasury';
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
