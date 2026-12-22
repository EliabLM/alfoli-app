'use client';

import { useState } from 'react';
import { fortnightOf, proposedTitle } from '@/domain/reconciliation';
import { localDate } from '@/domain/time';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { orOffline } from '../or-offline';
import { useFormAction } from '../use-form-action';
import { openReconciliationAction } from './actions';
import { TitleFields } from './title-fields';
import { formText, usePartAction } from './meeting-parts';

const open = orOffline(openReconciliationAction, 'No se abrió. Revise la conexión e intente de nuevo.');

function OpenForm({ onCancel }: { onCancel: () => void }) {
  const send = usePartAction(open, (form) => ({ part: 'OPEN', title: formText(form, 'title') }));
  const [state, action, pending] = useFormAction(send, { form: 'reconciliation-open', untilPage: true });
  const [initial] = useState(() => proposedTitle(fortnightOf(localDate(new Date()))));
  return (
    <form action={action} noValidate>
      <TitleFields initial={initial} error={state.error} pending={pending} submit="Abrir" submitting="Abriendo…" onCancel={onCancel} />
    </form>
  );
}

export function OpenReconciliation({ secondary = false }: { secondary?: boolean }) {
  const [asking, setAsking] = useState(false);
  return (
    <Dialog open={asking} onOpenChange={setAsking}>
      <DialogTrigger asChild>
        <Button size="lg" type="button" variant={secondary ? 'outline' : 'default'} className="w-full sm:w-auto">
          Abrir conciliación
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle className="pr-10">Abrir conciliación</DialogTitle>
        <OpenForm onCancel={() => setAsking(false)} />
      </DialogContent>
    </Dialog>
  );
}
