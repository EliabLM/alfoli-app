'use client';

import { useActionState, useEffect, useState } from 'react';
import { formatPesos } from '@/domain/money';
import { differenceLabel, type ChannelDifference } from '@/domain/reconciliation';
import { INITIAL_FORM_STATE } from '../form-state';
import { closeReconciliationAction, openReconciliationAction } from './actions';
import { CHANNEL_LABEL } from './real-money-section';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormError } from '@/components/ui/form-error';

// Not in the Alfolí Design (it has no reconciliation screen): built with its
// base components and tokens, as the edit and delete of an entry: 44 px touch
// targets, 10 px radius, green primary, a dialog to confirm what cannot be undone.

export function OpenReconciliationForm() {
  const [state, action, pending] = useActionState(openReconciliationAction, INITIAL_FORM_STATE);
  return (
    <form action={action} className="space-y-3">
      <FormError error={state.error} />
      <Button size="lg" type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? 'Abriendo…' : 'Abrir conciliación'}
      </Button>
    </form>
  );
}

type Person = { userId: string; name: string; role: 'TREASURER' | 'PASTOR' };
const ROLE_LABEL = { TREASURER: 'Tesorero', PASTOR: 'Pastor' } as const;

/**
 * Who was present and the button to close. Closing asks first: it cannot be
 * undone, and the entries it takes are no longer edited.
 */
export function CloseReconciliationForm({
  reconciliationId,
  people,
  pendingCount,
  differences,
  titheTransfer,
}: {
  reconciliationId: string;
  people: Person[];
  pendingCount: number;
  differences: ChannelDifference[];
  /** What closing will move to the Diezmo de diezmos. */
  titheTransfer: bigint;
}) {
  const [state, action, pending] = useActionState(closeReconciliationAction, INITIAL_FORM_STATE);
  // Controlled, so a rejected close keeps what was marked.
  const [present, setPresent] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (state.done) setAsking(false);
  }, [state.done]);

  // What does not square or was not noted is said before closing; it never blocks.
  const unsquared = differences.filter((line) => line.difference !== 0n);

  const toggle = (userId: string, checked: boolean) =>
    setPresent((current) => (checked ? [...current, userId] : current.filter((id) => id !== userId)));

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="reconciliationId" value={reconciliationId} />
      <fieldset>
        <legend className="text-base font-semibold">Presentes</legend>
        <p className="mt-1 text-sm text-muted-foreground">Marque quiénes estuvieron en la reunión: el acta lo dirá.</p>
        <div className="mt-2 space-y-1">
          {people.map((person) => (
            <label key={person.userId} className="flex min-h-11 items-center gap-3 text-base">
              <Checkbox
                name="attendeeIds"
                value={person.userId}
                checked={present.includes(person.userId)}
                onChange={(event) => toggle(person.userId, event.target.checked)}
              />
              <span>
                {person.name}
                <span className="ml-2 text-sm text-muted-foreground">{ROLE_LABEL[person.role]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Button size="lg" type="button" onClick={() => setAsking(true)} className="w-full sm:w-auto">
        Cerrar conciliación
      </Button>

      {asking && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-foreground/50 p-4">
          <div role="alertdialog" aria-label="Cerrar conciliación" className="w-full max-w-sm space-y-3 rounded-2xl bg-card p-5 shadow-xl">
            <h2 className="text-lg font-semibold">¿Cerrar la conciliación?</h2>
            <p className="text-sm text-muted-foreground">
              {pendingCount === 1 ? 'El movimiento pendiente queda conciliado' : `Los ${pendingCount} movimientos pendientes quedan conciliados`}: ya no
              se editan ni se borran, solo se anulan. Una conciliación cerrada no se reabre.
            </p>
            <p className="text-sm font-medium">
              {titheTransfer === 0n
                ? 'No se traslada nada al Diezmo de diezmos.'
                : `Se trasladan ${formatPesos(titheTransfer)} al Diezmo de diezmos.`}
            </p>
            {unsquared.length > 0 && (
              <Alert variant="warning">
                <ul>
                  {unsquared.map((line) => (
                    <li key={line.channel}>
                      {CHANNEL_LABEL[line.channel]}: {differenceLabel(line.difference).toLowerCase()}
                    </li>
                  ))}
                </ul>
                <p className="mt-1">Se puede cerrar así.</p>
              </Alert>
            )}
            <FormError error={state.error} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" size="lg" type="button" onClick={() => setAsking(false)}>
                Cancelar
              </Button>
              <Button size="lg" type="submit" disabled={pending}>
                {pending ? 'Cerrando…' : 'Cerrar'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
