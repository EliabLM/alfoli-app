'use client';

import { useActionState, useEffect, useState } from 'react';
import type { CatalogItem, CatalogNoun } from '@/domain/catalog';
import { INITIAL_FORM_STATE, type FormState } from '../form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

/** The server actions of one catalog, passed by its page. */
export type CatalogActions = { create: Action; rename: Action; change: Action };

const INPUT =
  'block w-full min-w-0 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20';
const PRIMARY =
  'rounded-lg bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900 disabled:opacity-60';
const SECONDARY =
  'rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-100 disabled:opacity-60';

function ErrorMessage({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
      {error}
    </p>
  );
}

export function NewItemForm({ noun, action }: { noun: CatalogNoun; action: Action }) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);

  return (
    <form action={submit} className="mt-6 space-y-3 rounded-lg border border-stone-200 bg-white p-4">
      <label className="block text-sm font-medium">
        Nombre del {noun} nuevo
        <input name="name" required maxLength={60} autoComplete="off" className={`mt-1 ${INPUT}`} />
      </label>
      <ErrorMessage error={state.error} />
      <button type="submit" disabled={pending} className={PRIMARY}>
        {pending ? 'Creando…' : `Crear ${noun}`}
      </button>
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
        <input name="name" required maxLength={60} defaultValue={item.name} autoFocus className={`mt-1 ${INPUT}`} />
      </label>
      <ErrorMessage error={state.error} />
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={PRIMARY}>
          Guardar
        </button>
        <button type="button" onClick={onDone} className={SECONDARY}>
          Cancelar
        </button>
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
        <span className={`font-medium break-words ${item.active ? '' : 'text-stone-500 line-through'}`}>{item.name}</span>
        {!item.active && (
          <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-700">Inactivo</span>
        )}
      </div>
      {canWrite &&
        (renaming ? (
          <RenameForm item={item} action={actions.rename} onDone={() => setRenaming(false)} />
        ) : (
          <form action={submit} className="mt-2 space-y-2">
            <input type="hidden" name="itemId" value={item.id} />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setRenaming(true)} className={SECONDARY}>
                Renombrar
              </button>
              {!item.protected && (
                <>
                  <button
                    type="submit"
                    name="operation"
                    value={item.active ? 'deactivate' : 'activate'}
                    disabled={pending}
                    className={SECONDARY}
                  >
                    {item.active ? 'Desactivar' : 'Activar'}
                  </button>
                  <button
                    type="submit"
                    name="operation"
                    value="delete"
                    disabled={pending}
                    onClick={(event) => {
                      if (!window.confirm(`¿Borrar el ${noun} «${item.name}»? Si ya tiene movimientos, solo se puede desactivar.`)) {
                        event.preventDefault();
                      }
                    }}
                    className={`${SECONDARY} text-red-800`}
                  >
                    Borrar
                  </button>
                </>
              )}
            </div>
            <ErrorMessage error={state.error} />
          </form>
        ))}
    </li>
  );
}
