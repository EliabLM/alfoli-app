'use server';

import { getDb } from '@/server/db';
import { TreasuryError, createMinistry, deleteMinistry, renameMinistry, setMinistryActive } from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';

const run = (operation: (userId: string) => Promise<unknown>) => runTreasuryAction('/ministerios', operation);

export async function createMinistryAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => createMinistry(getDb(), userId, { name: String(form.get('name') ?? '') }));
}

export async function renameMinistryAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => renameMinistry(getDb(), userId, String(form.get('itemId')), String(form.get('name') ?? '')));
}

/** Buttons on a row; the pressed one sends `operation`. */
export async function changeMinistryAction(_state: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get('itemId'));
  return run((userId) => {
    switch (form.get('operation')) {
      case 'activate':
        return setMinistryActive(getDb(), userId, id, true);
      case 'deactivate':
        return setMinistryActive(getDb(), userId, id, false);
      case 'delete':
        return deleteMinistry(getDb(), userId, id);
      default:
        throw new TreasuryError(['Operación desconocida.']);
    }
  });
}
