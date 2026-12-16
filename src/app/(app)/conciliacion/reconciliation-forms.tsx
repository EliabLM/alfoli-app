'use client';

import { useEffect, useState } from 'react';
import { differenceLabel, REAL_MONEY_MISSING, type AccountDifference } from '@/domain/reconciliation';
import type { FormState } from '../form-state';
import { orOffline } from '../or-offline';
import { useFormAction } from '../use-form-action';
import { closeReconciliationAction, openOpeningBalancesAction, openReconciliationAction } from './actions';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormError } from '@/components/ui/form-error';

const NOT_OPENED = 'No se abrió. Revise la conexión e intente de nuevo.';

const OPENINGS = {
  meeting: { run: orOffline(openReconciliationAction, NOT_OPENED), label: 'Abrir conciliación' },
  opening: { run: orOffline(openOpeningBalancesAction, NOT_OPENED), label: 'Cargar saldos iniciales' },
} as const;

export function OpenReconciliationForm({ kind = 'meeting', secondary = false }: { kind?: keyof typeof OPENINGS; secondary?: boolean }) {
  const { run, label } = OPENINGS[kind];
  const [state, action, pending] = useFormAction(run, { form: 'reconciliation-open', untilPage: true });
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
const CLOSE_UNKNOWN = 'No sabemos si la conciliación se cerró. Cuando vuelva la conexión, recargue la página para comprobarlo.';
const close = orOffline(closeReconciliationAction, CLOSE_UNKNOWN, CLOSE_UNKNOWN);
const ROLE_LABEL = { TREASURER: 'Tesorero', PASTOR: 'Pastor' } as const;

export function CloseReconciliationForm({
  reconciliationId,
  people,
  pendingCount,
  differences,
  opening,
  beforeClose,
}: {
  reconciliationId: string;
  people: Person[];
  pendingCount: number;
  differences: AccountDifference[];
  opening?: { loaded: boolean; unsaved: boolean };
  beforeClose?: () => Promise<boolean>;
}) {
  const [state, action, pending] = useFormAction(async (previous: FormState, form: FormData): Promise<FormState> => {
    if (beforeClose && !(await beforeClose())) return { ...previous, error: DISTRIBUTION_UNSAVED };
    return close(previous, form);
  }, { form: 'reconciliation-close', untilPage: true });
  const [present, setPresent] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (state.done) setAsking(false);
  }, [state.done]);

  const unsquared = differences.filter((line) => line.difference !== 0n);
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4">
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
