'use server';

import { getDb } from '@/server/db';
import { TreasuryError, createLineItem, deleteLineItem, renameLineItem, setLineItemActive } from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';

const run = (operation: (userId: string) => Promise<unknown>) => runTreasuryAction('/rubros', operation);

export async function createLineItemAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => createLineItem(getDb(), userId, { name: String(form.get('name') ?? '') }));
}

export async function renameLineItemAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => renameLineItem(getDb(), userId, String(form.get('itemId')), String(form.get('name') ?? '')));
}

/** Buttons on a row; the pressed one sends `operation`. */
export async function changeLineItemAction(_state: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get('itemId'));
  return run((userId) => {
    switch (form.get('operation')) {
      case 'activate':
        return setLineItemActive(getDb(), userId, id, true);
      case 'deactivate':
        return setLineItemActive(getDb(), userId, id, false);
      case 'delete':
        return deleteLineItem(getDb(), userId, id);
      default:
        throw new TreasuryError(['Operación desconocida.']);
    }
  });
}
