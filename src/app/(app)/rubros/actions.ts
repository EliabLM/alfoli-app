'use server';

import { getDb } from '@/server/db';
import type { LineItemInput, LineItemType } from '@/domain/line-items';
import { TreasuryError, createLineItem, deleteLineItem, setLineItemActive, updateLineItem } from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';

const run = (operation: (userId: string) => Promise<unknown>) => runTreasuryAction('/rubros', operation);

function lineItemInput(form: FormData): LineItemInput {
  const sent = (field: string) => (form.has(field) ? String(form.get(field)) : undefined);
  const type = sent('type');
  return {
    name: String(form.get('name') ?? ''),
    type: type === undefined ? undefined : ((type === 'TRANSFER' ? 'TRANSFER' : 'PAYMENT') satisfies LineItemType),
    ministryId: sent('ministryId'),
    toFundId: sent('toFundId'),
  };
}

export async function createLineItemAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => createLineItem(getDb(), userId, lineItemInput(form)));
}

export async function updateLineItemAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => updateLineItem(getDb(), userId, String(form.get('itemId')), lineItemInput(form)));
}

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
