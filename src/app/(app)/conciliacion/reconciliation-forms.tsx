'use client';

import { useEffect, useState } from 'react';
import { differenceLabel, REAL_MONEY_MISSING, type AccountDifference } from '@/domain/reconciliation';
import type { CloseBlock } from '@/domain/unsent-meeting';
import { OnlineButton } from '../offline/needs-connection';
import { useNeedsConnection } from '../offline/offline-mode';
import { CloseBlockNote, PartMark, useKeepPart } from './meeting-parts';
import type { FormState } from '../form-state';
import { orOffline } from '../or-offline';
import { useFormAction } from '../use-form-action';
import { closeReconciliationAction, openOpeningBalancesAction } from './actions';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormError } from '@/components/ui/form-error';

const NOT_OPENED = 'No se abrió. Revise la conexión e intente de nuevo.';

const openBalances = orOffline(openOpeningBalancesAction, NOT_OPENED);

export function OpenOpeningBalancesForm() {
  const [state, action, pending] = useFormAction(openBalances, { form: 'reconciliation-open', untilPage: true });
  return (
    <form action={action} className="space-y-3">
      <FormError error={state.error} />
      <OnlineButton size="lg" type="submit" disabled={pending} className="w-full sm:w-auto" noteClassName="w-full sm:w-auto">
        {pending ? 'Abriendo…' : 'Cargar saldos iniciales'}
      </OnlineButton>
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
  attendeeIds = [],
  marked,
  block = null,
  rejected = 0,
  pendingCount,
  differences,
  opening,
  beforeClose,
}: {
  reconciliationId: string;
  people: Person[];
  attendeeIds?: string[];
  marked?: boolean;
  block?: CloseBlock;
  rejected?: number;
  pendingCount: number;
  differences: AccountDifference[];
  opening?: { loaded: boolean; unsaved: boolean };
  beforeClose?: () => Promise<boolean>;
}) {
  const keep = useKeepPart();
  const offline = useNeedsConnection();
  const [state, action, pending] = useFormAction(async (previous: FormState, form: FormData): Promise<FormState> => {
    if (beforeClose && !(await beforeClose())) return { ...previous, error: DISTRIBUTION_UNSAVED };
    return close(previous, form);
  }, { form: 'reconciliation-close', untilPage: true });
  const [present, setPresent] = useState<string[]>(attendeeIds);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (state.done) setAsking(false);
  }, [state.done]);

  const unsquared = differences.filter((line) => line.difference !== 0n);
  const moneyMissing = Boolean(opening) && differences.some((line) => line.real === null);

  const toggle = (userId: string, checked: boolean) => {
    const next = checked ? [...present, userId] : present.filter((id) => id !== userId);
    setPresent(next);
    if (keep && offline) void keep({ part: 'ATTENDEES', attendeeIds: next });
  };

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="reconciliationId" value={reconciliationId} />
      <fieldset>
        <legend className="flex flex-wrap items-center gap-2 text-base font-semibold">
          Presentes
          <PartMark shown={marked} />
        </legend>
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

      <Button size="lg" type="button" disabled={block !== null} onClick={() => setAsking(true)} className="w-full sm:w-auto">
        Cerrar conciliación
      </Button>
      <CloseBlockNote block={block} rejected={rejected} />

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
