import type { CatalogItem, CatalogNoun } from '@/domain/catalog';
import { AppHeader } from '../app-header';
import { CatalogItemRow, NewItemForm, type CatalogActions } from './catalog-forms';

/** The page of one catalog: the form to add one and the list of all, active or not. */
export function CatalogPage({
  noun,
  title,
  description,
  items,
  canWrite,
  actions,
}: {
  noun: CatalogNoun;
  title: string;
  description: string;
  items: CatalogItem[];
  canWrite: boolean;
  actions: CatalogActions;
}) {
  return (
    <div className="min-h-dvh">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-muted-foreground">{description}</p>
        {canWrite && <NewItemForm noun={noun} action={actions.create} />}
        {items.length === 0 ? (
          <p className="mt-6 text-muted-foreground">Todavía no hay ninguno.</p>
        ) : (
          <ul className="mt-6 divide-y divide-border rounded-lg border border-border bg-card">
            {items.map((item) => (
              <CatalogItemRow key={item.id} noun={noun} item={item} canWrite={canWrite} actions={actions} />
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
