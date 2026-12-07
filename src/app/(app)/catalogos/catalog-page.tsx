import type { CatalogItem, CatalogNoun } from '@/domain/catalog';
import { Card } from '@/components/ui/card';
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
    <div>
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-[28px] leading-[34px] font-semibold">{title}</h1>
        <p className="mt-1 text-muted-foreground">{description}</p>
        {canWrite && <NewItemForm noun={noun} action={actions.create} />}
        {items.length === 0 ? (
          <Card className="mt-6 border-dashed p-6 text-center text-muted-foreground">Todavía no hay ninguno.</Card>
        ) : (
          <Card asChild className="mt-6 overflow-hidden">
            <ul className="divide-y divide-border">
            {items.map((item) => (
              <CatalogItemRow key={item.id} noun={noun} item={item} canWrite={canWrite} actions={actions} />
            ))}
            </ul>
          </Card>
        )}
      </main>
    </div>
  );
}
