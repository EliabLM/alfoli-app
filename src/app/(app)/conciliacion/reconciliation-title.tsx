'use client';

import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { orOffline } from '../or-offline';
import { useFormAction } from '../use-form-action';
import { useOnAccepted } from '../use-on-answer';
import { renameReconciliationAction } from './actions';
import { TitleFields } from './title-fields';
import { formText, usePartAction } from './meeting-parts';

const rename = orOffline(renameReconciliationAction);

type Props = { reconciliationId: string; title: string; onSaved: () => void };

function RenameForm({ reconciliationId, title, onSaved, onCancel }: Props & { onCancel: () => void }) {
  const send = usePartAction(rename, (form) => ({ part: 'TITLE', title: formText(form, 'title') }));
  const [state, action, pending] = useFormAction(send, { form: 'reconciliation-title' });
  useOnAccepted(state, onSaved);
  return (
    <form action={action} noValidate>
      <input type="hidden" name="reconciliationId" value={reconciliationId} />
      <TitleFields initial={title} error={state.error} pending={pending} submit="Guardar" submitting="Guardando…" onCancel={onCancel} />
    </form>
  );
}

export function ReconciliationTitle({ editable, ...props }: Props & { editable: boolean }) {
  const [editing, setEditing] = useState(false);
  const heading = <h2 className="min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">{props.title}</h2>;
  if (!editable) return heading;
  return (
    <Dialog open={editing} onOpenChange={setEditing}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {heading}
        <DialogTrigger asChild>
          <Button type="button" variant="outline">
            <Pencil aria-hidden="true" />
            Cambiar título
          </Button>
        </DialogTrigger>
      </div>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle className="pr-10">Cambiar título</DialogTitle>
        <RenameForm
          {...props}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            props.onSaved();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
