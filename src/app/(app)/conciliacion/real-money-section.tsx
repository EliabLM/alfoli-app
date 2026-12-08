'use client';

import { useActionState, useEffect, useId, useState } from 'react';
import type { Channel } from '@/domain/ledger';
import { formatPesos } from '@/domain/money';
import { differenceLabel, MAX_NOTE_LENGTH, type ChannelDifference } from '@/domain/reconciliation';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { INITIAL_FORM_STATE } from '../form-state';
import { NotLoaded } from '../load-state';
import type { Reloading } from '../use-reloadable';
import { AmountField } from '../libro/entry-form';
import { noteRealMoneyAction } from './actions';
import { Block } from './count-section';

// The real money (Plata real) of the meeting, against what the book says, one
// channel after the other so it reads the same on a phone. Like the count, it
// is not in the Design: it uses its amount field, badges and fields.

export const CHANNEL_LABEL: Record<Channel, string> = { CASH: 'Efectivo', TRANSFER: 'Transferencia' };

const FORM: Record<Channel, { field: string; button: string }> = {
  CASH: { field: 'Efectivo que tienen los pastores', button: 'Guardar efectivo real' },
  TRANSFER: { field: 'Saldo de la cuenta digital', button: 'Guardar saldo de la cuenta' },
};

export function DifferenceBadge({ difference }: { difference: bigint | null }) {
  const variant = difference === null ? 'unnoted' : difference === 0n ? 'reconciled' : difference < 0n ? 'negative' : 'pending';
  return (
    <Badge variant={variant} data-testid="difference" className="tabular-nums">
      {differenceLabel(difference)}
    </Badge>
  );
}

/** An amount as the amount field writes it: 480.000; empty when there is none. */
export const typed = (real: bigint | null) => (real === null ? '' : formatPesos(real).replace('$', ''));

function RealMoneyForm({ reconciliationId, line, onSaved }: { reconciliationId: string; line: ChannelDifference; onSaved: () => void }) {
  const id = useId();
  const [state, action, pending] = useActionState(noteRealMoneyAction, INITIAL_FORM_STATE);
  const [amount, setAmount] = useState(typed(line.real));
  const [note, setNote] = useState(line.note ?? '');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!state.done) return;
    setSaved(true);
    onSaved();
    // `onSaved` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  const change = (set: (value: string) => void) => (value: string) => {
    setSaved(false);
    set(value);
  };

  return (
    <form action={action} noValidate className="space-y-3">
      <input type="hidden" name="reconciliationId" value={reconciliationId} />
      <input type="hidden" name="channel" value={line.channel} />
      <AmountField label={FORM[line.channel].field} allowZero value={amount} onChange={change(setAmount)} />
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-note`}>Nota de la diferencia</Label>
        <Textarea
          id={`${id}-note`}
          name="note"
          rows={2}
          maxLength={MAX_NOTE_LENGTH}
          placeholder="Opcional: por qué no cuadra"
          value={note}
          onChange={(event) => change(setNote)(event.target.value)}
        />
      </div>
      {state.error && (
        <Alert variant="destructive" role="alert">
          {state.error}
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? 'Guardando…' : FORM[line.channel].button}
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {saved && !pending ? 'Guardado' : ''}
        </p>
      </div>
    </form>
  );
}

/** Each channel against the book. A pastor sees the same figures and notes, without the forms. */
export function RealMoneySection({
  reconciliationId,
  differences,
  canWrite,
  reloading,
  onSaved,
}: {
  reconciliationId: string;
  differences: ChannelDifference[];
  canWrite: boolean;
  reloading: Reloading;
  onSaved: () => void;
}) {
  return (
    <Block title="Plata real" hint="Lo que de verdad hay en cada medio, contra lo que dice el libro. Una diferencia no impide cerrar.">
      <NotLoaded reloading={reloading} what="la plata real" />
      {differences.map((line) => (
        <fieldset key={line.channel} className="min-w-0 space-y-3 rounded-lg border border-border p-3 sm:p-4">
          <legend className="px-1 text-sm font-semibold">{CHANNEL_LABEL[line.channel]}</legend>
          {reloading.status === 'ready' && (
            <dl className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm">
              <dt>Según el libro</dt>
              <dd data-testid="book-balance" className="text-right font-bold tabular-nums">
                {formatPesos(line.expected)}
              </dd>
              {!canWrite && line.real !== null && (
                <>
                  <dt>Plata real</dt>
                  <dd className="text-right font-bold tabular-nums">{formatPesos(line.real)}</dd>
                </>
              )}
              <dt>Diferencia</dt>
              <dd className="text-right">
                <DifferenceBadge difference={line.difference} />
              </dd>
            </dl>
          )}
          {canWrite ? (
            <RealMoneyForm reconciliationId={reconciliationId} line={line} onSaved={onSaved} />
          ) : (
            reloading.status === 'ready' &&
            line.note && <p className="text-sm break-words text-muted-foreground">{line.note}</p>
          )}
        </fieldset>
      ))}
    </Block>
  );
}
