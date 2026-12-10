'use client';

import type { AccountCatalog } from '@/server/treasury';
import type { FormState } from '../form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
export type AccountActions = { create: Action; rename: Action; change: Action; load: () => Promise<AccountCatalog> };

export function AccountsView(_props: { catalog: AccountCatalog; canWrite: boolean; actions: AccountActions }) {
  return null;
}
