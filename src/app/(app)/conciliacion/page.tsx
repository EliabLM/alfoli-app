import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getReconciliations, listFunds, listLineItems, listMembers, listMinistries } from '@/server/treasury';
import { loadReconciliationAction } from './actions';
import { ReconciliationView } from './reconciliation-view';

export const metadata: Metadata = { title: 'Conciliación · Alfolí' };

/**
 * The reconciliation (Conciliación) with the pastors (ADR 0002): open it on
 * the day of the meeting, count the money, mark who was present and close it.
 * Below, the closed ones, the most recent first, each with a summary and the
 * link to its minutes (./[id]/page.tsx).
 * Pastors read. The screen is ./reconciliation-view.tsx.
 */
export default async function ReconciliationPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const canWrite = current.church.role === 'TREASURER';
  const db = getDb();
  const userId = current.user.id;
  // The catalogs feed the forms of the count, which only the treasurer has.
  const [reconciliations, funds, ministries, lineItems, members] = await Promise.all([
    getReconciliations(db, userId),
    canWrite ? listFunds(db, userId) : [],
    canWrite ? listMinistries(db, userId, { activeOnly: true }) : [],
    canWrite ? listLineItems(db, userId, { activeOnly: true }) : [],
    canWrite ? listMembers(db, userId) : [],
  ]);
  const options = (items: { id: string; name: string }[]) => items.map(({ id, name }) => ({ id, name }));

  return (
    <ReconciliationView
      initial={reconciliations}
      canWrite={canWrite}
      funds={funds.filter((fund) => fund.active).map(({ id, name, kind }) => ({ id, name, kind }))}
      ministries={options(ministries)}
      lineItems={options(lineItems)}
      members={members}
      today={localDate(new Date())}
      load={loadReconciliationAction}
    />
  );
}
