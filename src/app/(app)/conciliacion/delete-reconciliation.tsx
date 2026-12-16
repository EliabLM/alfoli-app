'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import type { FormState } from '../form-state';
import { orOffline } from '../or-offline';
import { useFormAction } from '../use-form-action';
import { deleteReconciliationAction } from './actions';
import { useUnsavedStore } from './unsaved-distribution';

const DELETE_UNKNOWN = 'No sabemos si la conciliación se borró. Cuando vuelva la conexión, recargue la página para comprobarlo.';
const remove = orOffline(deleteReconciliationAction, DELETE_UNKNOWN, DELETE_UNKNOWN);

export function DeleteReconciliation({ reconciliationId, title }: { reconciliationId: string; title: string }) {
  const store = useUnsavedStore();
  const [asking, setAsking] = useState(false);
  const [state, action, pending] = useFormAction(
    async (previous: FormState, form: FormData): Promise<FormState> => {
      store?.deleting(reconciliationId);
      const answer = await remove(previous, form);
      if (!answer.error) store?.deleted(reconciliationId);
      else if (!answer.offline) store?.notDeleted(reconciliationId);
      return answer;
    },
    { form: 'reconciliation-delete', untilPage: true },
  );

  return (
    <div className="border-t border-border pt-4">
      <Button size="lg" type="button" variant="destructive-outline" onClick={() => setAsking(true)} className="w-full sm:w-auto">
        Borrar conciliación
      </Button>

      {asking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4">
          <form
            action={action}
            role="alertdialog"
            aria-label="Borrar conciliación"
            className="w-full max-w-sm space-y-3 rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow)]"
          >
            <input type="hidden" name="reconciliationId" value={reconciliationId} />
            <h2 className="text-lg font-semibold">¿Borrar la conciliación?</h2>
            <p className="text-sm font-medium break-words">{title}</p>
            <p className="text-sm text-muted-foreground">
              Se pierden el efectivo contado, la plata real, el reparto y los presentes. Los movimientos del Libro se conservan y siguen
              pendientes. No se puede deshacer.
            </p>
            <FormError error={state.error} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" size="lg" type="button" onClick={() => setAsking(false)}>
                Cancelar
              </Button>
              <Button size="lg" type="submit" variant="destructive" disabled={pending}>
                {pending ? 'Borrando…' : 'Borrar'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
