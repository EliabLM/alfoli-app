'use client';

import { useActionState, useEffect, useState } from 'react';
import { AlertTriangle, Check, Pencil } from 'lucide-react';
import { countedCashMessage, type CountedCash } from '@/domain/count';
import { formatPesos } from '@/domain/money';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { SavedToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { INITIAL_FORM_STATE } from '../form-state';
import { AmountField } from '../libro/entry-form';
import { NotLoaded } from '../load-state';
import type { Reloading } from '../use-reloadable';
import { noteCountedCashAction } from './actions';
import { orOffline } from './or-offline';
import { typed } from './real-money-section';

// The counted cash (Efectivo contado), as the Design (spec 128). A difference is
// amber and never red: it does not keep the reconciliation from closing.

const TONE: Record<CountedCash['status'], string> = {
  UNNOTED: 'bg-muted text-foreground',
  SQUARE: 'bg-accent text-accent-foreground',
  MISSING: 'bg-warning-soft text-warning',
  EXTRA: 'bg-warning-soft text-warning',
};

const note = orOffline(noteCountedCashAction, 'No se guardó. Revise la conexión e intente de nuevo.');

/** On a phone, the line that stays at the top of the count and takes to the block. */
export function CountedCashLine({ countedCash, targetId }: { countedCash: CountedCash; targetId: string }) {
  return (
    <button
      type="button"
      onClick={() => document.getElementById(targetId)?.scrollIntoView({ block: 'start' })}
      className={cn(
        'sticky top-0 z-20 flex min-h-11 w-full cursor-pointer items-center rounded-[10px] px-3 py-1.5 text-left text-sm font-semibold tabular-nums shadow-[var(--shadow)] md:hidden',
        TONE[countedCash.status],
      )}
    >
      Efectivo contado: {countedCashMessage(countedCash).title}
    </button>
  );
}

function CountedCashForm({
  reconciliationId,
  counted,
  onCancel,
  onSaved,
}: {
  reconciliationId: string;
  counted: bigint | null;
  /** Only when correcting one already noted. */
  onCancel?: () => void;
  onSaved: () => void;
}) {
  const [state, action, pending] = useActionState(note, INITIAL_FORM_STATE);
  const [amount, setAmount] = useState(typed(counted));

  useEffect(() => {
    if (state.done) onSaved();
    // `onSaved` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  return (
    <form action={action} noValidate aria-label="Efectivo contado" className="space-y-3">
      <input type="hidden" name="reconciliationId" value={reconciliationId} />
      <AmountField label="Billetes contados" value={amount} onChange={setAmount} />
      {state.error && (
        <Alert variant="destructive" role="alert">
          {state.error}
        </Alert>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button size="lg" type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? 'Guardando…' : 'Guardar efectivo contado'}
        </Button>
        {onCancel && (
          <Button variant="outline" size="lg" type="button" onClick={onCancel} className="w-full sm:w-auto">
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}

function Row({ label, amount, children }: { label: string; amount: bigint; children?: React.ReactNode }) {
  return (
    <>
      <dt className="min-w-0 break-words text-muted-foreground">
        {label}
        {children}
      </dt>
      <dd className="text-right tabular-nums">{formatPesos(amount)}</dd>
    </>
  );
}

/** The bills counted, how they compare and what was recorded in cash. A pastor sees the same, without the form. */
export function CountedCashBlock({
  reconciliationId,
  countedCash,
  canWrite,
  reloading,
  onSaved,
}: {
  reconciliationId: string;
  countedCash: CountedCash;
  canWrite: boolean;
  reloading: Reloading;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [saves, setSaves] = useState(0);
  const [toast, setToast] = useState(false);
  const current = reloading.status === 'ready';
  const { counted, status, others, reversals } = countedCash;
  const message = countedCashMessage(countedCash);
  const form = canWrite && (editing || counted === null);

  return (
    <>
      <NotLoaded reloading={reloading} what="el efectivo contado" />
      {current && (
        <div role="status" className={cn('flex items-start gap-3 rounded-xl px-4 py-3.5', TONE[status])}>
          {status === 'SQUARE' && <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0" />}
          {(status === 'MISSING' || status === 'EXTRA') && <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />}
          <div className="min-w-0">
            <b data-testid="counted-cash-status" className="block break-words tabular-nums">
              {message.title}
            </b>
            <span className="text-sm">{message.text}</span>
          </div>
        </div>
      )}
      {form && (
        // Without the figures it is not offered: it would be corrected blind.
        <div hidden={!current}>
          <CountedCashForm
            key={saves}
            reconciliationId={reconciliationId}
            counted={counted}
            onCancel={editing ? () => setEditing(false) : undefined}
            onSaved={() => {
              setEditing(false);
              setSaves((n) => n + 1);
              setToast(true);
              onSaved();
            }}
          />
        </div>
      )}
      {current && !form && (
        <div className="flex items-center justify-between gap-3">
          <p className="flex min-w-0 flex-col">
            <span className="text-[13px] text-muted-foreground">Billetes contados</span>
            <b data-testid="counted-cash-amount" className="font-serif text-[28px] break-words tabular-nums">
              {counted === null ? 'Sin anotar' : formatPesos(counted)}
            </b>
          </p>
          {canWrite && (
            <Button variant="outline" type="button" onClick={() => setEditing(true)}>
              <Pencil aria-hidden="true" />
              Corregir
            </Button>
          )}
        </div>
      )}
      {current && (
        <dl data-testid="cash-breakdown" className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 border-t border-border pt-3 text-sm">
          <Row label="Sobres" amount={countedCash.envelopes} />
          <Row label="Ofrendas en efectivo" amount={countedCash.offerings} />
          <Row label="Otros ingresos en efectivo del libro" amount={others.total}>
            {others.names.map((name, index) => (
              <span key={index} className="block text-xs">
                {name}
              </span>
            ))}
          </Row>
          {reversals !== 0n && <Row label="Anulaciones en efectivo" amount={reversals} />}
          <dt className="font-semibold">Registrado en efectivo</dt>
          <dd className="text-right font-bold tabular-nums">{formatPesos(countedCash.registered)}</dd>
        </dl>
      )}
      <p className="text-[13px] text-muted-foreground">Una diferencia no impide cerrar la conciliación: queda anotada en el acta.</p>
      {toast && (
        <SavedToast key={saves} onDone={() => setToast(false)}>
          Efectivo contado guardado.
        </SavedToast>
      )}
    </>
  );
}
