'use server';

import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import {
  closeReconciliation,
  getReconciliations,
  openReconciliation,
  recordEnvelope,
  saveLooseCash,
  type Reconciliations,
} from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';

// runTreasuryAction checks the session and the privacy notice: the (app)
// layout does not cover a server action.

export async function openReconciliationAction(): Promise<FormState> {
  return runTreasuryAction('/conciliacion', (userId) => openReconciliation(getDb(), userId));
}

/** The form carries the reconciliation in a hidden field; the service looks it up in the church of the user. */
export async function closeReconciliationAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/conciliacion', (userId) =>
    closeReconciliation(getDb(), userId, {
      reconciliationId: String(form.get('reconciliationId') ?? ''),
      attendeeIds: form.getAll('attendeeIds').map(String),
    }),
  );
}

// The count does not revalidate: the screen asks for the reconciliation again
// with loadReconciliationAction, as the book does (see ../libro/actions.ts).
const count = (operation: (userId: string) => Promise<unknown>) =>
  runTreasuryAction('/conciliacion', operation, { revalidate: false });

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

export async function recordEnvelopeAction(_state: FormState, form: FormData): Promise<FormState> {
  return count((userId) =>
    recordEnvelope(getDb(), userId, {
      reconciliationId: text(form, 'reconciliationId'),
      memberId: text(form, 'memberId'),
      amount: text(form, 'amount'),
    }),
  );
}

export async function saveLooseCashAction(_state: FormState, form: FormData): Promise<FormState> {
  return count((userId) =>
    saveLooseCash(getDb(), userId, { reconciliationId: text(form, 'reconciliationId'), amount: text(form, 'amount') }),
  );
}

/** The reconciliations of the church, for the screen to load them again after a change. */
export async function loadReconciliationAction(): Promise<Reconciliations> {
  const { user } = await requireAppAccess();
  return getReconciliations(getDb(), user.id);
}
