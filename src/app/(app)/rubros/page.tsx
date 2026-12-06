import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { listLineItems } from '@/server/treasury';
import { CatalogPage } from '../catalogos/catalog-page';
import { changeLineItemAction, createLineItemAction, renameLineItemAction } from './actions';

export const metadata: Metadata = { title: 'Rubros · Alfolí' };

export default async function RubrosPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const items = await listLineItems(getDb(), current.user.id);

  return (
    <CatalogPage
      noun="rubro"
      title="Rubros"
      description="La partida del gasto, para los reportes. Es opcional al registrar un gasto."
      items={items}
      canWrite={current.church.role === 'TREASURER'}
      actions={{ create: createLineItemAction, rename: renameLineItemAction, change: changeLineItemAction }}
    />
  );
}
