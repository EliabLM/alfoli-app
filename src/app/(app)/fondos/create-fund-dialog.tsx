'use client';

import { useActionState, useEffect, useId, useState } from 'react';
import { groupPesos } from '@/domain/money';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { INITIAL_FORM_STATE, type FormState } from '../form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
export type CreatedFund = { name: string; id?: string };

function CreateFundForm({ action, onCreated, onCancel }: { action: Action; onCreated: (fund: CreatedFund) => void; onCancel: () => void }) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  const [name, setName] = useState('');
  const [balance, setBalance] = useState('');
  const id = useId();
  useEffect(() => {
    if (state.done) onCreated({ name: name.trim().replace(/\s+/g, ' '), id: state.savedId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  return (
    <form action={submit} noValidate className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-name`}>Nombre</Label>
        <Input id={`${id}-name`} name="name" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <FormError error={state.error} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-balance`}>Saldo inicial (opcional)</Label>
        <div className="flex h-11 items-center gap-2 rounded-lg border border-input bg-card pl-3 focus-within:border-primary focus-within:ring-[3px] focus-within:ring-ring/25">
          <span aria-hidden="true" className="text-muted-foreground">
            $
          </span>
          <input
            id={`${id}-balance`}
            name="openingBalance"
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            aria-describedby={`${id}-hint`}
            value={balance}
            onChange={(event) => setBalance(groupPesos(event.target.value))}
            className="h-full min-w-0 flex-1 bg-transparent pr-3 text-base tabular-nums outline-none"
          />
        </div>
        <p id={`${id}-hint`} className="text-[13px] text-muted-foreground">
          Si el fondo ya tenía plata en papel, anótela: queda como su primera entrada.
        </p>
      </div>
      <Alert variant="info">Se crea también su rubro de traslado para el reparto.</Alert>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending} className="flex-1 basis-36">
          {pending ? 'Creando…' : 'Crear fondo'}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} className="flex-1 basis-36">
          Cancelar
        </Button>
      </div>
    </form>
  );
}

export function CreateFundDialog({
  open,
  onOpenChange,
  action,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  action: Action;
  onCreated: (fund: CreatedFund) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle className="pr-10">Crear fondo</DialogTitle>
        <CreateFundForm
          action={action}
          onCancel={() => onOpenChange(false)}
          onCreated={(fund) => {
            onOpenChange(false);
            onCreated(fund);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
