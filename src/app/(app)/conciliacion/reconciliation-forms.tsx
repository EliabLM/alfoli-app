'use client';

import { useActionState, useEffect, useState } from 'react';
import { formatPesos } from '@/domain/money';
import { differenceLabel, REAL_MONEY_MISSING, type AccountDifference } from '@/domain/reconciliation';
import { INITIAL_FORM_STATE, type FormState } from '../form-state';
import { closeReconciliationAction, openOpeningBalancesAction, openReconciliationAction } from './actions';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormError } from '@/components/ui/form-error';

// Not in the Alfolí Design (it has no reconciliation screen): built with its
// base components and tokens, as the edit and delete of an entry: 44 px touch
// targets, 10 px radius, green primary, a dialog to confirm what cannot be undone.

const OPENINGS = {
  meeting: { run: openReconciliationAction, label: 'Abrir conciliación' },
  opening: { run: openOpeningBalancesAction, label: 'Cargar saldos iniciales' },
} as const;

/** The button that opens a reconciliation: that of a meeting, or the first one with the opening balances. */
export function OpenReconciliationForm({ kind = 'meeting', secondary = false }: { kind?: keyof typeof OPENINGS; secondary?: boolean }) {
  const { run, label } = OPENINGS[kind];
  const [state, action, pending] = useActionState(run, INITIAL_FORM_STATE);
  return (
    <form action={action} className="space-y-3">
      <FormError error={state.error} />
      <Button size="lg" type="submit" variant={secondary ? 'outline' : 'default'} disabled={pending} className="w-full sm:w-auto">
        {pending ? 'Abriendo…' : label}
      </Button>
    </form>
  );
}

type Person = { userId: string; name: string; role: 'TREASURER' | 'PASTOR' };

const DISTRIBUTION_UNSAVED = 'No pudimos guardar el último cambio del reparto. Revise la conexión a internet y cierre otra vez.';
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
  opening,
  beforeClose,
}: {
  reconciliationId: string;
  people: Person[];
  pendingCount: number;
  differences: AccountDifference[];
  /** What closing will move to the Diezmo de diezmos. */
  titheTransfer: bigint;
  /** Only in the opening one: whether any balance is saved, and whether something typed is not. */
  opening?: { loaded: boolean; unsaved: boolean };
  /** Saves what the distribution still has waiting; false if it could not. */
  beforeClose?: () => Promise<boolean>;
}) {
  // The last change of the distribution is saved first: otherwise the close could leave it out.
  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData): Promise<FormState> => {
    if (beforeClose && !(await beforeClose())) return { ...previous, error: DISTRIBUTION_UNSAVED };
    return closeReconciliationAction(previous, form);
  }, INITIAL_FORM_STATE);
  // To keep what was marked after a rejected close.
  const [present, setPresent] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (state.done) setAsking(false);
  }, [state.done]);

  // What does not square or was not noted is said before closing; it never blocks.
  const unsquared = differences.filter((line) => line.difference !== 0n);
  // The opening one is the only chance to note how far the book starts from the real money.
  const moneyMissing = Boolean(opening) && differences.some((line) => line.real === null);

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
                // Not `checked`: the reset after the action goes back to the default, so the default follows.
                defaultChecked={present.includes(person.userId)}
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
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-overlay p-4">
          <div role="alertdialog" aria-label="Cerrar conciliación" className="w-full max-w-sm space-y-3 rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow)]">
            <h2 className="text-lg font-semibold">¿Cerrar la conciliación?</h2>
            <p className="text-sm text-muted-foreground">
              {pendingCount === 1
                ? 'El movimiento pendiente queda conciliado: ya no se edita ni se borra, solo se anula.'
                : `Los ${pendingCount} movimientos pendientes quedan conciliados: ya no se editan ni se borran, solo se anulan.`}{' '}
              Una conciliación cerrada no se reabre.
            </p>
            {opening && (
              <p className="text-sm font-medium">Los saldos iniciales quedan como la primera conciliación y no se cargan otra vez.</p>
            )}
            {opening && !opening.loaded && (
              <Alert variant="warning">No ha guardado ningún saldo inicial: si cierra así, ya no podrá cargarlos.</Alert>
            )}
            {opening?.unsaved && <Alert variant="warning">Hay saldos escritos sin guardar: no entran en la conciliación.</Alert>}
            {(!opening || titheTransfer > 0n) && (
              <p className="text-sm font-medium">
                {titheTransfer === 0n
                  ? 'No se traslada nada al Diezmo de diezmos.'
                  : `Se trasladan ${formatPesos(titheTransfer)} al Diezmo de diezmos.`}
              </p>
            )}
            {moneyMissing && <Alert variant="warning">{REAL_MONEY_MISSING}</Alert>}
            {!moneyMissing && unsquared.length > 0 && (
              <Alert variant="warning">
                <ul>
                  {unsquared.map((line) => (
                    <li key={line.accountId}>
                      {line.name}: {differenceLabel(line.difference).toLowerCase()}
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
              <Button size="lg" type="submit" disabled={pending || moneyMissing}>
                {pending ? 'Cerrando…' : 'Cerrar'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
