'use client';

import { useActionState, useEffect, useState } from 'react';
import type { CatalogItem, CatalogNoun } from '@/domain/catalog';
import { INITIAL_FORM_STATE, type FormState } from '../form-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';


type Action = (state: FormState, form: FormData) => Promise<FormState>;

/** The server actions of one catalog, passed by its page. */
export type CatalogActions = { create: Action; rename: Action; change: Action };


function ErrorMessage({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 text-sm text-destructive">
      {error}
    </p>
  );
}

export function NewItemForm({ noun, action }: { noun: CatalogNoun; action: Action }) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);

  return (
    <form action={submit} className="mt-6 space-y-3 rounded-lg border border-border bg-card p-4">
      <label className="block text-sm font-medium">
        Nombre del {noun} nuevo
        <Input name="name" required maxLength={60} autoComplete="off" className="mt-1" />
      </label>
      <ErrorMessage error={state.error} />
      <Button type="submit" disabled={pending}>
        {pending ? 'Creando…' : `Crear ${noun}`}
      </Button>
    </form>
  );
}

function RenameForm({ item, action, onDone }: { item: CatalogItem; action: Action; onDone: () => void }) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  useEffect(() => {
    if (state.done) onDone();
  }, [state.done, onDone]);

  return (
    <form action={submit} className="mt-2 space-y-2">
      <input type="hidden" name="itemId" value={item.id} />
      <label className="block text-sm font-medium">
        Nuevo nombre
        <Input name="name" required maxLength={60} defaultValue={item.name} autoFocus className="mt-1" />
      </label>
      <ErrorMessage error={state.error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          Guardar
        </Button>
        <Button variant="outline" size="sm" type="button" onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

export function CatalogItemRow({
  noun,
  item,
  canWrite,
  actions,
}: {
  noun: CatalogNoun;
  item: CatalogItem;
  canWrite: boolean;
  actions: Pick<CatalogActions, 'rename' | 'change'>;
}) {
  const [renaming, setRenaming] = useState(false);
  const [state, submit, pending] = useActionState(actions.change, INITIAL_FORM_STATE);

  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`font-medium break-words ${item.active ? '' : 'text-muted-foreground line-through'}`}>{item.name}</span>
        {!item.active && (
          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">Inactivo</span>
        )}
      </div>
      {canWrite &&
        (renaming ? (
          <RenameForm item={item} action={actions.rename} onDone={() => setRenaming(false)} />
        ) : (
          <form action={submit} className="mt-2 space-y-2">
            <input type="hidden" name="itemId" value={item.id} />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" type="button" onClick={() => setRenaming(true)}>
                Renombrar
              </Button>
              {!item.protected && (
                <>
                  <Button variant="outline" size="sm"
                    type="submit"
                    name="operation"
                    value={item.active ? 'deactivate' : 'activate'}
                    disabled={pending}

                 >
                    {item.active ? 'Desactivar' : 'Activar'}
                  </Button>
                  <Button variant="outline" size="sm"
                    type="submit"
                    name="operation"
                    value="delete"
                    disabled={pending}
                    onClick={(event) => {
                      if (!window.confirm(`¿Borrar el ${noun} «${item.name}»? Si ya tiene movimientos, solo se puede desactivar.`)) {
                        event.preventDefault();
                      }
                    }}
                    className="text-destructive"
                  >
                    Borrar
                  </Button>
                </>
              )}
            </div>
            <ErrorMessage error={state.error} />
          </form>
        ))}
    </li>
  );
}
