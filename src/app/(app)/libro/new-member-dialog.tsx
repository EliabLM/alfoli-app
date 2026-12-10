'use client';

import Link from 'next/link';
import { useId, useState, useTransition, type FormEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { Loader2, User, Users } from 'lucide-react';
import { findSameName, planNewMember, type Member, type MemberType } from '@/domain/members';
import { normalizeName } from '@/domain/user-name';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Segmented, segmentedItemClassName } from '@/components/ui/segmented';
import { cn } from '@/lib/utils';
import { INITIAL_FORM_STATE } from '../form-state';
import { createMemberAction, loadMembersAction } from '../miembros/actions';

const NOT_CREATED = 'No se creó el miembro. Revise la conexión e intente de nuevo.';
const TYPES = [
  { value: 'PERSON', label: 'Persona', Icon: User },
  { value: 'FAMILY', label: 'Familia', Icon: Users },
] as const;

/**
 * "Nuevo miembro" of the Design (spec 113, stories 9 to 15): a sheet at the
 * bottom of a phone, a centered dialog on a laptop. It creates with the action
 * of Miembros, and never repeats a name: it offers the active member that has
 * it, or says where to activate the deactivated one.
 */
export function NewMemberDialog({
  typed,
  members,
  onCreated,
  onChosen,
  onClose,
  returnFocus,
}: {
  /** What was in the search, as the name to start with. */
  typed: string;
  members: Member[];
  /** A member this dialog learnt of, for the catalog. */
  onCreated: (member: Member) => void;
  /** The dialog has closed on this member: the one created or the one that had the name. */
  onChosen: (member: Member, created: boolean) => void;
  onClose: () => void;
  /** Where the cursor goes back to on cancelling. */
  returnFocus: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const [open, setOpen] = useState(true);
  const [name, setName] = useState(() => normalizeName(typed));
  const [type, setType] = useState<MemberType>('PERSON');
  const [error, setError] = useState<string | null>(null);
  const [same, setSame] = useState<Member | null>(null);
  const [picked, setPicked] = useState<{ member: Member; created: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  function finish(member: Member, created: boolean) {
    setPicked({ member, created });
    setOpen(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The dialog is drawn outside the form of the register, but React still hands it this submit.
    event.stopPropagation();
    if (pending) return;
    setError(null);
    const repeated = findSameName(members, name);
    if (repeated) return setSame(repeated);
    const data = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const state = await createMemberAction(INITIAL_FORM_STATE, data);
        if (state.savedId) {
          const member: Member = { id: state.savedId, name: normalizeName(name), type, active: true };
          onCreated(member);
          return finish(member, true);
        }
        // A name that follows the rules and was refused may have been taken on another device.
        const taken = planNewMember([], { name, type }).ok ? findSameName(await loadMembersAction(), name) : null;
        if (!taken) return setError(state.error);
        onCreated(taken);
        setSame(taken);
      } catch {
        setError(NOT_CREATED);
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // While it is being created it cannot be cancelled: it would exist anyway.
        if (!next && !pending) setOpen(false);
      }}
    >
      <DialogContent
        closeLabel="Cancelar y volver al buscador"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // Gone before the cursor moves: an Enter that follows at once would
          // otherwise ask this closed dialog to open, and nothing would happen (issue 199).
          flushSync(onClose);
          // Here the dialog no longer holds the cursor, so it can go to the amount or to the search.
          if (picked) onChosen(picked.member, picked.created);
          else returnFocus.current?.focus();
        }}
      >
        <span aria-hidden="true" className="absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-border sm:hidden" />
        <DialogTitle className="pr-10 text-[22px]">Nuevo miembro</DialogTitle>
        <DialogDescription className="sr-only">Nombre y tipo del miembro nuevo.</DialogDescription>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <div className="space-y-1.5">
            <label htmlFor={`${id}-name`} className="block text-sm font-medium">
              Nombre como va en el libro
            </label>
            <Input
              id={`${id}-name`}
              name="name"
              autoComplete="off"
              readOnly={pending}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
                setSame(null);
              }}
              aria-invalid={error || same ? true : undefined}
              aria-describedby={`${id}-name-help`}
            />
            {error ? (
              <p id={`${id}-name-help`} role="alert" className="text-[13px] text-destructive">
                {error}
              </p>
            ) : (
              <p id={`${id}-name-help`} className="text-[13px] text-muted-foreground">
                Si es familia, solo los apellidos. Solo letras, espacios, guion y apóstrofo.
              </p>
            )}
          </div>

          {same && (
            <div role="alert" className="flex flex-col items-start gap-2.5 rounded-xl bg-warning-soft px-3.5 py-3 text-sm text-warning">
              {same.active ? (
                <>
                  <span>
                    <b>Ya hay un miembro con ese nombre:</b> {same.name} · {same.type === 'FAMILY' ? 'familia' : 'persona'}. No se crea
                    otro para no partir sus diezmos.
                  </span>
                  <Button type="button" className="h-auto min-h-11 max-w-full whitespace-normal" onClick={() => finish(same, false)}>
                    Elegir a {same.name}
                  </Button>
                </>
              ) : (
                <span>
                  <b>«{same.name}» está desactivado.</b> No se crea otro. Se activa en{' '}
                  <Link href="/miembros" className="font-bold text-warning underline">
                    Miembros
                  </Link>
                  .
                </span>
              )}
            </div>
          )}

          <fieldset disabled={pending}>
            <legend className="mb-2 text-sm font-medium">Tipo</legend>
            <Segmented>
              {TYPES.map(({ value, label, Icon }) => (
                <label key={value} className={cn(segmentedItemClassName(type === value), 'gap-2')}>
                  <input
                    type="radio"
                    name="type"
                    value={value}
                    checked={type === value}
                    onChange={() => setType(value)}
                    className="sr-only"
                  />
                  <Icon aria-hidden="true" className="size-[18px]" />
                  {label}
                </label>
              ))}
            </Segmented>
          </fieldset>

          <div className="flex flex-wrap justify-end gap-2.5">
            <Button type="button" variant="outline" size="lg" disabled={pending} onClick={() => setOpen(false)} className="flex-[1_1_120px]">
              Cancelar
            </Button>
            <Button type="submit" size="lg" disabled={pending || same !== null} className="flex-[1_1_160px]">
              {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
              {pending ? 'Creando…' : 'Crear miembro'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
