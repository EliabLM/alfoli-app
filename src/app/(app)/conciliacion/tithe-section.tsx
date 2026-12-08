'use client';

import { useActionState, useEffect, useState } from 'react';
import { formatPesos } from '@/domain/money';
import type { TitheTransfer } from '@/domain/tithe-of-tithes';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { INITIAL_FORM_STATE } from '../form-state';
import { NotLoaded } from '../load-state';
import type { Reloading } from '../use-reloadable';
import { AmountField } from '../libro/entry-form';
import { adjustTitheTransferAction } from './actions';
import { Block } from './count-section';
import { typed } from './real-money-section';

// The transfer to the Diezmo de diezmos: the proposed 10 % and the amount the
// closing will move. The Design has no screen for it: it uses its amount field,
// as the real money does.

function TitheForm({ reconciliationId, transfer, onSaved }: { reconciliationId: string; transfer: TitheTransfer; onSaved: () => void }) {
  const [state, action, pending] = useActionState(adjustTitheTransferAction, INITIAL_FORM_STATE);
  const [amount, setAmount] = useState(typed(transfer.amount));
  const [saved, setSaved] = useState(false);
  // The proposal moves with the count: the field follows what will be moved.
  useEffect(() => setAmount(typed(transfer.amount)), [transfer.amount]);

  useEffect(() => {
    if (!state.done) return;
    setSaved(true);
    onSaved();
    // `onSaved` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  return (
    <form action={action} noValidate className="space-y-3">
      <input type="hidden" name="reconciliationId" value={reconciliationId} />
      <AmountField
        label="Monto a trasladar"
        allowZero
        value={amount}
        onChange={(value) => {
          setSaved(false);
          setAmount(value);
        }}
      />
      <p className="text-sm text-muted-foreground">
        Puede cambiarlo o dejarlo en cero. Lo que no se traslade no queda pendiente para otra quincena.
      </p>
      {state.error && (
        <Alert variant="destructive" role="alert">
          {state.error}
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? 'Guardando…' : 'Guardar monto'}
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {saved && !pending ? 'Guardado' : ''}
        </p>
      </div>
    </form>
  );
}

/** The proposal of the meeting (stories 50 and 51). A pastor sees the figures without the form. */
export function TitheSection({
  reconciliationId,
  transfer,
  canWrite,
  reloading,
  onSaved,
}: {
  reconciliationId: string;
  transfer: TitheTransfer;
  canWrite: boolean;
  reloading: Reloading;
  onSaved: () => void;
}) {
  return (
    <Block
      title="Diezmo de diezmos"
      hint="El 10 % de los diezmos de esta conciliación, sin centavos. Al cerrar se traslada del fondo de diezmos."
    >
      <NotLoaded reloading={reloading} what="el diezmo de diezmos" />
      <div hidden={reloading.status !== 'ready'} className="space-y-3">
        {reloading.status === 'ready' && (
          <dl className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm">
            <dt>Diezmos de la conciliación</dt>
            <dd data-testid="tithes-total" className="text-right font-bold tabular-nums">
              {formatPesos(transfer.tithes)}
            </dd>
            <dt>10 % propuesto</dt>
            <dd data-testid="tithe-proposal" className="text-right font-bold tabular-nums">
              {formatPesos(transfer.proposal)}
            </dd>
            {!canWrite && (
              <>
                <dt>Se va a trasladar</dt>
                <dd className="text-right font-bold tabular-nums">{formatPesos(transfer.amount)}</dd>
              </>
            )}
          </dl>
        )}
        {transfer.adjusted && (
          <p className="text-sm text-muted-foreground">Cambiado a mano: la propuesta es {formatPesos(transfer.proposal)}.</p>
        )}
        {canWrite && <TitheForm reconciliationId={reconciliationId} transfer={transfer} onSaved={onSaved} />}
      </div>
    </Block>
  );
}
