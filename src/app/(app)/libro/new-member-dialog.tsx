'use client';

import Link from 'next/link';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { findSameName, MEMBER_TYPE_LABELS, MEMBER_TYPES, memberTypeWord, planNewMember, type Member, type MemberType } from '@/domain/members';
import type { UnsentMember } from '@/domain/unsent';
import { planUnsentMember } from '@/domain/unsent-member';
import { normalizeName } from '@/domain/user-name';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Segmented, segmentedItemClassName } from '@/components/ui/segmented';
import { cn } from '@/lib/utils';
import { inTime, NoAnswerError } from '../answer-limit';
import { INITIAL_FORM_STATE } from '../form-state';
import { createMemberAction, loadMembersAction } from '../miembros/actions';
import { MEMBER_NAME_HELP } from '../miembros/member-name-help';
import { MEMBER_TYPE_ICONS } from '../miembros/member-type-icons';
import { useAppVersion, useNeedsConnection, useOfflineMode } from '../offline/offline-mode';
import { NOT_KEPT } from '../offline/record-unsent';
import { useUnsent } from '../offline/unsent';
import { NO_ANSWER } from '../or-offline';
import { reported } from '../save-reports';
import { useWaiting } from '../use-waiting';

const NOT_CREATED = 'No se creó el miembro. Revise la conexión e intente de nuevo.';

export function NewMemberDialog({
  typed,
  members,
  onCreated,
  onChosen,
  onClose,
  returnFocus,
}: {
  typed: string;
  members: Member[];
  onCreated: (member: Member) => void;
  onChosen: (member: Member, created: boolean) => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const [open, setOpen] = useState(true);
  const [name, setName] = useState(() => normalizeName(typed));
  const [type, setType] = useState<MemberType>('PERSON');
  const [error, setError] = useState<string | null>(null);
  const [same, setSame] = useState<Member | null>(null);
  const [picked, setPicked] = useState<{ member: Member; created: boolean } | null>(null);
  const [pending, run] = useWaiting();
  const keeping = useOfflineMode();
  const offline = useNeedsConnection();
  const appVersion = useAppVersion();
  const { recordMember } = useUnsent();

  async function keepUnsent() {
    const item: UnsentMember = { kind: 'MEMBER', submissionId: crypto.randomUUID(), deviceAt: new Date(), appVersion, input: { name, type } };
    const planned = planUnsentMember(members, item);
    if (!planned.ok) return setError(planned.errors.join(' '));
    try {
      await recordMember(item, planned.member);
    } catch {
      return setError(NOT_KEPT);
    }
    finish(planned.member, true);
  }

  function finish(member: Member, created: boolean) {
    setPicked({ member, created });
    setOpen(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (pending) return;
    setError(null);
    const repeated = findSameName(members, name);
    if (repeated) return setSame(repeated);
    const data = new FormData(event.currentTarget);
    if (offline) return run(keepUnsent);
    run(async () => {
      try {
        const state = await reported('member-new', () => createMemberAction(INITIAL_FORM_STATE, data));
        if (state.savedId) {
          const member: Member = { id: state.savedId, name: normalizeName(name), type, active: true };
          onCreated(member);
          return finish(member, true);
        }
        const taken = planNewMember([], { name, type }).ok ? findSameName(await inTime(loadMembersAction), name) : null;
        if (!taken) return setError(state.error);
        onCreated(taken);
        setSame(taken);
      } catch (failure) {
        if (keeping) return keepUnsent();
        setError(failure instanceof NoAnswerError ? NO_ANSWER : NOT_CREATED);
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) setOpen(false);
      }}
    >
      <DialogContent
        closeLabel="Cancelar y volver al buscador"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          flushSync(onClose);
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
                {MEMBER_NAME_HELP[type]}
              </p>
            )}
          </div>

          {same && (
            <div role="alert" className="flex flex-col items-start gap-2.5 rounded-xl bg-warning-soft px-3.5 py-3 text-sm text-warning">
              {same.active ? (
                <>
                  <span>
                    <b>Ya hay un miembro con ese nombre:</b> {same.name} · {memberTypeWord(same.type)}. No se crea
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
            <Segmented className="grid-cols-3">
              {MEMBER_TYPES.map((value) => {
                const Icon = MEMBER_TYPE_ICONS[value];
                return (
                <label key={value} className={cn(segmentedItemClassName(type === value), 'h-14 min-w-0 flex-col gap-0.5 text-sm sm:h-11 sm:flex-row sm:gap-1.5')}>
                  <input
                    type="radio"
                    name="type"
                    value={value}
                    checked={type === value}
                    onChange={() => setType(value)}
                    className="sr-only"
                  />
                  <Icon aria-hidden="true" className="size-[18px]" />
                  {MEMBER_TYPE_LABELS[value]}
                </label>
                );
              })}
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
