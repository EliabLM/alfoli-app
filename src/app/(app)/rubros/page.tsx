import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { listFunds, listLineItems, listMinistries } from '@/server/treasury';
import { changeLineItemAction, createLineItemAction, updateLineItemAction } from './actions';
import { LineItemsView } from './line-items-view';

export const metadata: Metadata = { title: 'Rubros' };

/** Rubros of the Design: the treasurer creates and changes them; a pastor only reads. */
export default async function RubrosPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const db = getDb();
  const userId = current.user.id;
  const [items, funds, ministries] = await Promise.all([
    listLineItems(db, userId),
    listFunds(db, userId),
    listMinistries(db, userId),
  ]);

  return (
    <LineItemsView
      items={items}
      funds={funds}
      ministries={ministries}
      canWrite={current.church.role === 'TREASURER'}
      actions={{ create: createLineItemAction, update: updateLineItemAction, change: changeLineItemAction }}
    />
  );
}
