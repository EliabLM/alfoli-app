'use server';

import { getDb } from '@/server/db';
import { TreasuryError, createMember, setMemberActive, updateMember } from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';

// Each one goes through runTreasuryAction: it checks the session and the
// privacy notice, which the (app) layout does not do for a server action.
const run = (operation: (userId: string) => Promise<unknown>) => runTreasuryAction('/miembros', operation);

export async function createMemberAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    createMember(getDb(), userId, { name: String(form.get('name') ?? ''), type: String(form.get('type') ?? '') }),
  );
}

export async function updateMemberAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    updateMember(getDb(), userId, String(form.get('memberId')), {
      name: String(form.get('name') ?? ''),
      type: String(form.get('type') ?? ''),
    }),
  );
}

/** Buttons on a row; the pressed one sends `operation`. Members are never deleted. */
export async function changeMemberAction(_state: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get('memberId'));
  return run((userId) => {
    switch (form.get('operation')) {
      case 'activate':
        return setMemberActive(getDb(), userId, id, true);
      case 'deactivate':
        return setMemberActive(getDb(), userId, id, false);
      default:
        throw new TreasuryError(['Operación desconocida.']);
    }
  });
}
