'use server';

import { getDb } from '@/server/db';
import { closeReconciliation, openReconciliation } from '@/server/treasury';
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
