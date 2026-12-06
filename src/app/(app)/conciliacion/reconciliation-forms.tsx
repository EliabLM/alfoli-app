'use client';

import { useActionState, useEffect, useState } from 'react';
import { INITIAL_FORM_STATE } from '../form-state';
import { closeReconciliationAction, openReconciliationAction } from './actions';

// Not in the Alfolí Design (it has no reconciliation screen): built with its
// base components and tokens, as the edit and delete of an entry: 44 px touch
// targets, 10 px radius, green #1F5C45, a dialog to confirm what cannot be undone.
const BUTTON = 'h-12 rounded-[10px] px-5 text-base font-semibold disabled:opacity-60';
export const PRIMARY = `${BUTTON} bg-[#1F5C45] text-white hover:bg-[#184A38]`;
const OUTLINE = `${BUTTON} border border-[#8C877B] bg-white text-[#1C1A17] hover:bg-[#EFEDE6]`;

function ErrorMessage({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-[10px] border border-[#F3B8B2] bg-[#FDECEA] px-3 py-2.5 text-sm text-[#B42318]">
      {error}
    </p>
  );
}

export function OpenReconciliationForm() {
  const [state, action, pending] = useActionState(openReconciliationAction, INITIAL_FORM_STATE);
  return (
    <form action={action} className="space-y-3">
      <ErrorMessage error={state.error} />
      <button type="submit" disabled={pending} className={`${PRIMARY} w-full sm:w-auto`}>
        {pending ? 'Abriendo…' : 'Abrir conciliación'}
      </button>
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
}: {
  reconciliationId: string;
  people: Person[];
  pendingCount: number;
}) {
  const [state, action, pending] = useActionState(closeReconciliationAction, INITIAL_FORM_STATE);
  // Controlled, so a rejected close keeps what was marked.
  const [present, setPresent] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (state.done) setAsking(false);
  }, [state.done]);

  const toggle = (userId: string, checked: boolean) =>
    setPresent((current) => (checked ? [...current, userId] : current.filter((id) => id !== userId)));

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="reconciliationId" value={reconciliationId} />
      <fieldset>
        <legend className="text-base font-semibold">Presentes</legend>
        <p className="mt-1 text-sm text-[#605B52]">Marque quiénes estuvieron en la reunión: el acta lo dirá.</p>
        <div className="mt-2 space-y-1">
          {people.map((person) => (
            <label key={person.userId} className="flex min-h-11 items-center gap-3 text-base">
              <input
                type="checkbox"
                name="attendeeIds"
                value={person.userId}
                checked={present.includes(person.userId)}
                onChange={(event) => toggle(person.userId, event.target.checked)}
                className="size-5 shrink-0 accent-[#1F5C45]"
              />
              <span>
                {person.name}
                <span className="ml-2 text-sm text-[#605B52]">{ROLE_LABEL[person.role]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <button type="button" onClick={() => setAsking(true)} className={`${PRIMARY} w-full sm:w-auto`}>
        Cerrar conciliación
      </button>

      {asking && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#1C1A17]/50 p-4">
          <div role="alertdialog" aria-label="Cerrar conciliación" className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold">¿Cerrar la conciliación?</h2>
            <p className="text-sm text-[#605B52]">
              {pendingCount === 1 ? 'El movimiento pendiente queda conciliado' : `Los ${pendingCount} movimientos pendientes quedan conciliados`}: ya no
              se editan ni se borran, solo se anulan. Una conciliación cerrada no se reabre.
            </p>
            <ErrorMessage error={state.error} />
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setAsking(false)} className={OUTLINE}>
                Cancelar
              </button>
              <button type="submit" disabled={pending} className={PRIMARY}>
                {pending ? 'Cerrando…' : 'Cerrar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
