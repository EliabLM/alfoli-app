import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getAccountCatalog } from '@/server/treasury';
import { AccountsView } from './accounts-view';
import { changeAccountAction, createAccountAction, loadAccountsAction, renameAccountAction } from './actions';

export const metadata: Metadata = { title: 'Cuentas' };

/** Cuentas of the Design: the treasurer creates and changes them; a pastor only reads. */
export default async function CuentasPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const catalog = await getAccountCatalog(getDb(), current.user.id);

  return (
    <AccountsView
      catalog={catalog}
      canWrite={current.church.role === 'TREASURER'}
      actions={{ create: createAccountAction, rename: renameAccountAction, change: changeAccountAction, load: loadAccountsAction }}
    />
  );
}
