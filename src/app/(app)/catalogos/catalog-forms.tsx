'use client';

import { useEffect, useState } from 'react';
import type { CatalogItem, CatalogNoun } from '@/domain/catalog';
import type { FormState } from '../form-state';
import { NOT_DELETED, NOT_SAVED, orOffline } from '../or-offline';
import { useFormAction } from '../use-form-action';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';


type Action = (state: FormState, form: FormData) => Promise<FormState>;

export type CatalogActions = { create: Action; rename: Action; change: Action };


export function NewItemForm({ noun, action }: { noun: CatalogNoun; action: Action }) {
  const [state, submit, pending] = useFormAction(
    orOffline(action, `No se creó el ${noun}. Revise la conexión e intente de nuevo.`),
    { form: 'catalog-create', untilPage: true },
  );
  const [name, setName] = useState('');
  useEffect(() => {
    if (state.done) setName('');
  }, [state.done]);

  return (
    <Card asChild>
      <form action={submit} className="mt-6 flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-item-name">Nombre del {noun} nuevo</Label>
          <Input id="new-item-name" name="name" required autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <FormError error={state.error} />
        <Button type="submit" disabled={pending} className="self-start">
          {pending ? 'Creando…' : `Crear ${noun}`}
        </Button>
      </form>
    </Card>
  );
}

function RenameForm({ item, action, onDone }: { item: CatalogItem; action: Action; onDone: () => void }) {
  const [state, submit, pending] = useFormAction(orOffline(action), { form: 'catalog-rename', untilPage: true });
  const [name, setName] = useState(item.name);
  useEffect(() => {
    if (state.done) onDone();
  }, [state.done, onDone]);

  return (
    <form action={submit} className="mt-3 flex flex-col gap-3">
      <input type="hidden" name="itemId" value={item.id} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`rename-${item.id}`}>Nuevo nombre</Label>
        <Input id={`rename-${item.id}`} name="name" required value={name} onChange={(event) => setName(event.target.value)} autoFocus />
      </div>
      <FormError error={state.error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          Guardar
        </Button>
        <Button variant="outline" type="button" onClick={onDone}>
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
  const [state, submit, pending] = useFormAction(
    (previous: FormState, form: FormData) =>
      orOffline(actions.change, form.get('operation') === 'delete' ? NOT_DELETED : NOT_SAVED)(previous, form),
    { form: 'catalog-change', untilPage: true },
  );

  return (
    <li className="p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`font-medium break-words ${item.active ? '' : 'text-muted-foreground line-through'}`}>{item.name}</span>
        {!item.active && <Badge variant="restricted">Inactivo</Badge>}
      </div>
      {canWrite &&
        (renaming ? (
          <RenameForm item={item} action={actions.rename} onDone={() => setRenaming(false)} />
        ) : (
          <form action={submit} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="itemId" value={item.id} />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" type="button" onClick={() => setRenaming(true)}>
                Renombrar
              </Button>
              {!item.protected && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    type="submit"
                    name="operation"
                    value={item.active ? 'deactivate' : 'activate'}
                    disabled={pending}
                  >
                    {item.active ? 'Desactivar' : 'Activar'}
                  </Button>
                  <Button
                    type="submit"
                    name="operation"
                    value="delete"
                    disabled={pending}
                    onClick={(event) => {
                      if (!window.confirm(`¿Borrar el ${noun} «${item.name}»? Si ya tiene movimientos, solo se puede desactivar.`)) {
                        event.preventDefault();
                      }
                    }}
                    variant="destructive-outline"
                    size="sm"
                  >
                    Borrar
                  </Button>
                </>
              )}
            </div>
            <FormError error={state.error} />
          </form>
        ))}
    </li>
  );
}
