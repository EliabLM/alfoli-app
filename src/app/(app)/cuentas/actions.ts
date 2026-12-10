'use server';

import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import {
  TreasuryError,
  createMoneyAccount,
  getAccountCatalog,
  renameMoneyAccount,
  setMoneyAccountActive,
  type AccountCatalog,
} from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';

// Each write goes through runTreasuryAction: it checks the session and the
// privacy notice, which the (app) layout does not do for a server action. The
// page has a loading state, so the writes do not revalidate and the screen
// asks for the list again (see ../miembros/actions.ts).
const run = (operation: (userId: string) => Promise<unknown>) =>
  runTreasuryAction('/cuentas', operation, { revalidate: false });

export async function createAccountAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => createMoneyAccount(getDb(), userId, { name: String(form.get('name') ?? '') }));
}

export async function renameAccountAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) => renameMoneyAccount(getDb(), userId, String(form.get('accountId')), String(form.get('name') ?? '')));
}

/** Buttons on a row; the pressed one sends `operation`. Accounts are never deleted. */
export async function changeAccountAction(_state: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get('accountId'));
  return run((userId) => {
    switch (form.get('operation')) {
      case 'activate':
        return setMoneyAccountActive(getDb(), userId, id, true);
      case 'deactivate':
        return setMoneyAccountActive(getDb(), userId, id, false);
      default:
        throw new TreasuryError(['Operación desconocida.']);
    }
  });
}

/** The accounts with their balances, for the screen to reload its list after a change. */
export async function loadAccountsAction(): Promise<AccountCatalog> {
  const { user } = await requireAppAccess();
  return getAccountCatalog(getDb(), user.id);
}
