'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { isSetAside } from '@/domain/fund-ledger';
import type { Fund } from '@/domain/funds';
import { changeFundAction, createFundAction, renameFundAction, type FormState } from './actions';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';


const INITIAL: FormState = { error: null, done: 0 };


export function NewFundForm() {
  const [state, action, pending] = useActionState(createFundAction, INITIAL);
  // Controlled, so a refused fund keeps what was typed (React resets the form after each action).
  const [name, setName] = useState('');
  const [restricted, setRestricted] = useState(false);
  useEffect(() => {
    if (!state.done) return;
    setName('');
    setRestricted(false);
  }, [state.done]);

  return (
    <Card asChild>
      <form action={action} className="mt-6 flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-fund-name">Nombre del fondo nuevo</Label>
          <Input id="new-fund-name" name="name" required autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <label className="flex min-h-11 items-center gap-3 text-[15px]">
          {/* Not `checked`: the reset after the action goes back to the default, so the default follows. */}
          <Checkbox name="restricted" defaultChecked={restricted} onChange={(event) => setRestricted(event.target.checked)} />
          Restringido: avisar si su saldo queda en negativo
        </label>
        <FormError error={state.error} />
        <Button type="submit" disabled={pending} className="self-start">
          {pending ? 'Creando…' : 'Crear fondo'}
        </Button>
      </form>
    </Card>
  );
}

function RenameForm({ fund, onDone }: { fund: Fund; onDone: () => void }) {
  const [state, action, pending] = useActionState(renameFundAction, INITIAL);
  const [name, setName] = useState(fund.name);
  useEffect(() => {
    if (state.done) onDone();
  }, [state.done, onDone]);

  return (
    <form action={action} className="mt-3 flex flex-col gap-3">
      <input type="hidden" name="fundId" value={fund.id} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`rename-${fund.id}`}>Nuevo nombre</Label>
        <Input id={`rename-${fund.id}`} name="name" required value={name} onChange={(event) => setName(event.target.value)} autoFocus />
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

export function FundItem({ fund, canWrite }: { fund: Fund; canWrite: boolean }) {
  const [renaming, setRenaming] = useState(false);
  const [state, action, pending] = useActionState(changeFundAction, INITIAL);
  const isTitheOfTithes = fund.kind === 'TITHE_OF_TITHES';

  return (
    <li className="p-4">
      <div className="flex flex-wrap items-center gap-2">
        {/* A set-aside fund opens its ledger (issue 170) until the screen Fondos exists; the General's is the book. */}
        {isSetAside(fund) ? (
          <Link
            href={`/fondos/${fund.id}`}
            className={`font-medium break-words text-primary underline-offset-4 hover:underline ${fund.active ? '' : 'line-through'}`}
          >
            {fund.name}
          </Link>
        ) : (
          <span className={`font-medium break-words ${fund.active ? '' : 'text-muted-foreground line-through'}`}>{fund.name}</span>
        )}
        {isTitheOfTithes && <Badge variant="reconciled">Recibe el 10 % de los diezmos</Badge>}
        {fund.restricted && <Badge variant="pending">Restringido</Badge>}
        {!fund.active && <Badge variant="restricted">Inactivo</Badge>}
      </div>
      {canWrite &&
        (renaming ? (
          <RenameForm fund={fund} onDone={() => setRenaming(false)} />
        ) : (
          <form action={action} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="fundId" value={fund.id} />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" type="button" onClick={() => setRenaming(true)}>
                Renombrar
              </Button>
              <Button
                variant="outline"
                size="sm"
                type="submit"
                name="operation"
                value={fund.restricted ? 'unrestrict' : 'restrict'}
                disabled={pending}
              >
                {fund.restricted ? 'Quitar restricción' : 'Marcar restringido'}
              </Button>
              {!isTitheOfTithes && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    type="submit"
                    name="operation"
                    value={fund.active ? 'deactivate' : 'activate'}
                    disabled={pending}
                  >
                    {fund.active ? 'Desactivar' : 'Activar'}
                  </Button>
                  <Button
                    type="submit"
                    name="operation"
                    value="delete"
                    disabled={pending}
                    onClick={(event) => {
                      if (!window.confirm(`¿Borrar el fondo «${fund.name}»? Si ya tiene movimientos, solo se puede desactivar.`)) {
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
