import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getReconciliations, listFunds, listLineItems, listMembers, listMinistries, listMoneyAccounts } from '@/server/treasury';
import { loadReconciliationAction } from './actions';
import { ReconciliationView } from './reconciliation-view';

export const metadata: Metadata = { title: 'Conciliación' };

export default async function ReconciliationPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const canWrite = current.church.role === 'TREASURER';
  const db = getDb();
  const userId = current.user.id;
  const [reconciliations, funds, ministries, lineItems, members, accounts] = await Promise.all([
    getReconciliations(db, userId),
    canWrite ? listFunds(db, userId) : [],
    canWrite ? listMinistries(db, userId, { activeOnly: true }) : [],
    canWrite ? listLineItems(db, userId, { activeOnly: true }) : [],
    canWrite ? listMembers(db, userId) : [],
    canWrite ? listMoneyAccounts(db, userId) : [],
  ]);
  const options = (items: { id: string; name: string }[]) => items.map(({ id, name }) => ({ id, name }));

  return (
    <ReconciliationView
      initial={reconciliations}
      canWrite={canWrite}
      funds={funds.filter((fund) => fund.active).map(({ id, name, kind }) => ({ id, name, kind }))}
      ministries={options(ministries)}
      lineItems={options(lineItems.filter((item) => item.type === 'PAYMENT'))}
      members={members}
      accounts={accounts}
      today={localDate(new Date())}
      load={loadReconciliationAction}
    />
  );
}
