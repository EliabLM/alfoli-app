import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { listMinistries } from '@/server/treasury';
import { CatalogPage } from '../catalogos/catalog-page';
import { changeMinistryAction, createMinistryAction, renameMinistryAction } from './actions';

export const metadata: Metadata = { title: 'Ministerios · Alfolí' };

export default async function MinisteriosPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const items = await listMinistries(getDb(), current.user.id);

  return (
    <CatalogPage
      noun="ministerio"
      title="Ministerios"
      description="Las áreas de la iglesia que gastan. Administración es para lo que no es de ningún ministerio."
      items={items}
      canWrite={current.church.role === 'TREASURER'}
      actions={{ create: createMinistryAction, rename: renameMinistryAction, change: changeMinistryAction }}
    />
  );
}
