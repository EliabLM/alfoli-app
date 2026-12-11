import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getFundsOverview } from '@/server/treasury';
import { changeFundAction, createFundAction, loadFundsAction, renameFundAction } from '../actions';
import { FundsView } from '../funds-view';

export const metadata: Metadata = { title: 'Fondos' };

/** Fondos of the Design: the treasurer creates and changes them; a pastor only reads. */
export default async function FundsPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const overview = await getFundsOverview(getDb(), current.user.id);

  return (
    <FundsView
      overview={overview}
      canWrite={current.church.role === 'TREASURER'}
      actions={{ create: createFundAction, rename: renameFundAction, change: changeFundAction, load: loadFundsAction }}
    />
  );
}
