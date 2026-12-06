'use client';

import { useActionState, useEffect, useState } from 'react';
import type { Fund } from '@/domain/funds';
import { changeFundAction, createFundAction, renameFundAction, type FormState } from './actions';

const INITIAL: FormState = { error: null, done: 0 };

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

export function NewFundForm() {
  const [state, action, pending] = useActionState(createFundAction, INITIAL);

  return (
    <form action={action} className="mt-6 space-y-3 rounded-lg border border-stone-200 bg-white p-4">
      <label className="block text-sm font-medium">
        Nombre del fondo nuevo
        <input name="name" required maxLength={60} autoComplete="off" className={`mt-1 ${INPUT}`} />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input name="restricted" type="checkbox" className="size-4" />
        Restringido: avisar si su saldo queda en negativo
      </label>
      <ErrorMessage error={state.error} />
      <button type="submit" disabled={pending} className={PRIMARY}>
        {pending ? 'Creando…' : 'Crear fondo'}
      </button>
    </form>
  );
}

function Badge({ children, tone }: { children: React.ReactNode; tone: 'amber' | 'stone' | 'emerald' }) {
  const colors = {
    amber: 'bg-amber-100 text-amber-900',
    stone: 'bg-stone-200 text-stone-700',
    emerald: 'bg-emerald-100 text-emerald-900',
  }[tone];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${colors}`}>{children}</span>;
}

function RenameForm({ fund, onDone }: { fund: Fund; onDone: () => void }) {
  const [state, action, pending] = useActionState(renameFundAction, INITIAL);
  useEffect(() => {
    if (state.done) onDone();
  }, [state.done, onDone]);

  return (
    <form action={action} className="mt-2 space-y-2">
      <input type="hidden" name="fundId" value={fund.id} />
      <label className="block text-sm font-medium">
        Nuevo nombre
        <input name="name" required maxLength={60} defaultValue={fund.name} autoFocus className={`mt-1 ${INPUT}`} />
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

export function FundItem({ fund, canWrite }: { fund: Fund; canWrite: boolean }) {
  const [renaming, setRenaming] = useState(false);
  const [state, action, pending] = useActionState(changeFundAction, INITIAL);
  const isTitheOfTithes = fund.kind === 'TITHE_OF_TITHES';

  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`font-medium break-words ${fund.active ? '' : 'text-stone-500 line-through'}`}>{fund.name}</span>
        {isTitheOfTithes && <Badge tone="emerald">Recibe el 10 % de los diezmos</Badge>}
        {fund.restricted && <Badge tone="amber">Restringido</Badge>}
        {!fund.active && <Badge tone="stone">Inactivo</Badge>}
      </div>
      {canWrite &&
        (renaming ? (
          <RenameForm fund={fund} onDone={() => setRenaming(false)} />
        ) : (
          <form action={action} className="mt-2 space-y-2">
            <input type="hidden" name="fundId" value={fund.id} />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setRenaming(true)} className={SECONDARY}>
                Renombrar
              </button>
              <button
                type="submit"
                name="operation"
                value={fund.restricted ? 'unrestrict' : 'restrict'}
                disabled={pending}
                className={SECONDARY}
              >
                {fund.restricted ? 'Quitar restricción' : 'Marcar restringido'}
              </button>
              {!isTitheOfTithes && (
                <>
                  <button
                    type="submit"
                    name="operation"
                    value={fund.active ? 'deactivate' : 'activate'}
                    disabled={pending}
                    className={SECONDARY}
                  >
                    {fund.active ? 'Desactivar' : 'Activar'}
                  </button>
                  <button
                    type="submit"
                    name="operation"
                    value="delete"
                    disabled={pending}
                    onClick={(event) => {
                      if (!window.confirm(`¿Borrar el fondo «${fund.name}»? Si ya tiene movimientos, solo se puede desactivar.`)) {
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
