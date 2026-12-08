'use client';

import { unstable_rethrow } from 'next/navigation';
import { useActionState, useEffect, useId, useRef, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { LOOSE_CASH_CONCEPT, type CountLine } from '@/domain/count';
import { MAX_CONCEPT_LENGTH } from '@/domain/ledger';
import { formatPesos, groupPesos } from '@/domain/money';
import { dayLabel } from '@/domain/time';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SavedToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { INITIAL_FORM_STATE, type FormState } from '../form-state';
import { AmountField } from '../libro/entry-form';
import { NotLoaded } from '../load-state';
import type { Reloading } from '../use-reloadable';
import { deleteLooseCashAction, saveLooseCashAction } from './actions';

// The cash offerings of the count, as the Design (spec 128): one form to add or
// correct, and the list with its buttons.

type Action = (state: FormState, form: FormData) => Promise<FormState>;

/** An action that could not reach the server says so in the form, with what was typed still there. */
const orOffline =
  (action: Action, message: string): Action =>
  async (state, form) => {
    try {
      return await action(state, form);
    } catch (error) {
      // A redirect (the session ended) is not a lost connection.
      unstable_rethrow(error);
      return { error: message, done: 0 };
    }
  };

const save = orOffline(saveLooseCashAction, 'No se guardó. Revise la conexión e intente de nuevo.');
const remove = orOffline(deleteLooseCashAction, 'No se borró. Revise la conexión e intente de nuevo.');

function OfferingForm({
  reconciliationId,
  editing,
  onCancel,
  onSaved,
}: {
  reconciliationId: string;
  /** The offering being corrected; null for a new one. The form is mounted again for each one. */
  editing: CountLine | null;
  onCancel: () => void;
  onSaved: (savedId: string | undefined) => void;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(save, INITIAL_FORM_STATE);
  const [amount, setAmount] = useState(editing ? groupPesos(formatPesos(editing.amount)) : '');
  const [concept, setConcept] = useState(editing && editing.concept !== LOOSE_CASH_CONCEPT ? editing.concept : '');
  const amountInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) amountInput.current?.focus();
  }, [editing]);

  useEffect(() => {
    if (!state.done) return;
    setAmount('');
    setConcept('');
    onSaved(state.savedId);
    // `onSaved` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  return (
    <form action={action} noValidate aria-label="Ofrenda en efectivo" className="space-y-3">
      <input type="hidden" name="reconciliationId" value={reconciliationId} />
      <input type="hidden" name="entryId" value={editing?.id ?? ''} />
      <AmountField value={amount} onChange={setAmount} inputRef={amountInput} />
      <div className="space-y-1.5">
        <label htmlFor={`${id}-concept`} className="block text-sm font-medium">
          Concepto (opcional)
        </label>
        <Input
          id={`${id}-concept`}
          name="concept"
          autoComplete="off"
          maxLength={MAX_CONCEPT_LENGTH}
          placeholder={LOOSE_CASH_CONCEPT}
          value={concept}
          onChange={(event) => setConcept(event.target.value)}
        />
      </div>
      {editing && <p className="text-[13px] text-info">Corrigiendo &quot;{editing.concept}&quot;.</p>}
      {state.error && (
        <Alert variant="destructive" role="alert">
          {state.error}
        </Alert>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button size="lg" type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? 'Guardando…' : editing ? 'Guardar cambios' : 'Guardar ofrenda'}
        </Button>
        {editing && (
          <Button variant="outline" size="lg" type="button" onClick={onCancel} className="w-full sm:w-auto">
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}

/** Deleting takes it out of the book too: it asks first. */
function ConfirmDelete({ line, onCancel, onDeleted }: { line: CountLine; onCancel: () => void; onDeleted: () => void }) {
  const [state, action, pending] = useActionState(remove, INITIAL_FORM_STATE);

  useEffect(() => {
    if (state.done) onDeleted();
    // `onDeleted` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent role="alertdialog" className="sm:max-w-sm">
        <DialogTitle className="pr-10 break-words">¿Borrar &quot;{line.concept}&quot;?</DialogTitle>
        <DialogDescription>
          Sale del conteo y del libro, y el total de ofrendas baja {formatPesos(line.amount)}.
        </DialogDescription>
        <form action={action} className="flex flex-col gap-3">
          <input type="hidden" name="entryId" value={line.id} />
          {state.error && (
            <Alert variant="destructive" role="alert">
              {state.error}
            </Alert>
          )}
          <Button variant="destructive" size="lg" type="submit" disabled={pending}>
            Borrar
          </Button>
          <Button variant="outline" size="lg" type="button" onClick={onCancel}>
            Cancelar
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function LooseCash({
  reconciliationId,
  lines,
  canWrite,
  reloading,
  onSaved,
}: {
  reconciliationId: string;
  lines: CountLine[];
  canWrite: boolean;
  reloading: Reloading;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState<CountLine | null>(null);
  const [deleting, setDeleting] = useState<CountLine | null>(null);
  const [newId, setNewId] = useState<string>();
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null);
  const current = reloading.status === 'ready';

  const done = (text: string) => {
    setToast((last) => ({ key: (last?.key ?? 0) + 1, text }));
    onSaved();
  };

  return (
    <>
      {canWrite && (
        // Without the list it is not offered: saving again would record it twice.
        <div hidden={!current}>
          <OfferingForm
            key={editing?.id ?? 'new'}
            reconciliationId={reconciliationId}
            editing={editing}
            onCancel={() => setEditing(null)}
            onSaved={(savedId) => {
              setNewId(savedId);
              setEditing(null);
              done(editing ? 'Ofrenda corregida.' : 'Ofrenda guardada.');
            }}
          />
        </div>
      )}
      <NotLoaded reloading={reloading} what="las ofrendas en efectivo" />
      {current && lines.length === 0 && (
        <p className="text-sm text-muted-foreground">Aún no hay ofrendas en efectivo en esta quincena.</p>
      )}
      {current && lines.length > 0 && (
        <ul className="divide-y divide-secondary">
          {lines.map((line) => (
            <li key={line.id} className={cn('flex min-h-11 items-center gap-2 py-1.5', line.id === newId && '-mx-2 rounded bg-new-row px-2')}>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold break-words">{line.concept}</span>
                <span className="block text-[13px] text-muted-foreground">
                  {dayLabel(line.date)} · efectivo{line.id === newId && ' · recién guardada'}
                </span>
              </span>
              <span className="font-bold whitespace-nowrap tabular-nums">{formatPesos(line.amount)}</span>
              {canWrite && (
                <span className="flex">
                  <Button variant="ghost" size="icon" type="button" aria-label={`Corregir ${line.concept}`} onClick={() => setEditing(line)}>
                    <Pencil aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="icon" type="button" aria-label={`Borrar ${line.concept}`} onClick={() => setDeleting(line)}>
                    <Trash2 aria-hidden="true" />
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {deleting && (
        <ConfirmDelete
          line={deleting}
          onCancel={() => setDeleting(null)}
          onDeleted={() => {
            if (editing?.id === deleting.id) setEditing(null);
            setDeleting(null);
            done('Ofrenda borrada.');
          }}
        />
      )}
      {toast && (
        <SavedToast key={toast.key} onDone={() => setToast(null)}>
          {toast.text}
        </SavedToast>
      )}
    </>
  );
}
