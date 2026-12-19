import { useEffect, useId, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { findSameName, MEMBER_TYPE_LABELS, MEMBER_TYPES, memberInitialsOf, type MemberType } from '@/domain/members';
import type { MemberSummary } from '@/server/treasury';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { FormState } from '../form-state';
import { orOffline } from '../or-offline';
import { useFormAction } from '../use-form-action';
import { useOnAccepted } from '../use-on-answer';
import { MEMBER_NAME_HELP } from './member-name-help';
import { MEMBER_TYPE_ICONS } from './member-type-icons';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
export type MemberFormActions = {
  create: Action;
  update: Action;
  change: Action;
  load: () => Promise<MemberSummary[]>;
};

export const titheCountText = (count: number) => `${count} ${count === 1 ? 'diezmo' : 'diezmos'}`;

export function Avatar({ name, active, className }: { name: string; active: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-10 flex-none items-center justify-center rounded-full text-sm font-bold md:size-8 md:text-xs',
        active ? 'bg-accent text-accent-foreground' : 'bg-secondary text-muted-foreground',
        className,
      )}
    >
      {memberInitialsOf(name)}
    </span>
  );
}

export type FormTarget = { member: MemberSummary } | { member: null; name: string };

export function MemberSheet({
  target,
  actions,
  onClose,
  onSaved,
  onDeactivate,
  claims = false,
}: {
  target: FormTarget;
  actions: MemberFormActions;
  onClose: () => void;
  onSaved: (message: string, savedId?: string) => void;
  onDeactivate: (member: MemberSummary) => void;
  claims?: boolean;
}) {
  const { member } = target;
  const id = useId();
  const [state, submit, pending] = useFormAction(
    member ? orOffline(actions.update) : orOffline(actions.create, 'No se creó el miembro. Revise la conexión e intente de nuevo.'),
    { form: 'member-save' },
  );
  const [change, applyChange, changing] = useFormAction(orOffline(actions.change), { form: 'member-change' });
  const [name, setName] = useState(member ? member.name : target.name);
  const [type, setType] = useState<MemberType>(member?.type ?? 'PERSON');
  const title = member ? 'Editar miembro' : 'Agregar miembro';
  useOnAccepted(state, () => onSaved(member ? 'Cambios guardados.' : 'Miembro agregado.', state.savedId));
  useOnAccepted(change, () => onSaved('Miembro activado de nuevo.', change.savedId));
  const [everyone, setEveryone] = useState<MemberSummary[]>([]);
  const { load } = actions;
  useEffect(() => {
    if (!state.error || state.offline) return;
    load().then(setEveryone, () => setEveryone([]));
  }, [state, load]);

  const same = state.error ? findSameName(everyone, name, member?.id) : null;
  const offered = same && !same.active ? same : undefined;
  const busy = pending || changing;

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="md:inset-auto md:top-1/2 md:left-1/2 md:h-auto md:max-h-[90dvh] md:w-[480px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-xl">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <SheetDescription>{member ? 'Cambie el nombre o el tipo del miembro.' : 'Escriba el nombre del miembro nuevo.'}</SheetDescription>
        <form action={submit} className="flex min-h-0 flex-1 flex-col">
          {member && <input type="hidden" name="memberId" value={member.id} />}
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 md:px-6">
            <div className="flex flex-col gap-1.5 text-sm font-medium">
              <label htmlFor={`${id}-name`}>Nombre como va en el libro</label>
              <Input
                id={`${id}-name`}
                name="name"
                required
                autoComplete="off"
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Ana Gómez o García Pérez"
                aria-invalid={state.error ? true : undefined}
                aria-describedby={`${id}-name-help`}
                className="h-12 md:h-11"
              />
              {state.error ? (
                <span id={`${id}-name-help`} role="alert" className="text-[13px] font-normal text-destructive">
                  {state.error}
                </span>
              ) : (
                <span id={`${id}-name-help`} className="text-[13px] font-normal text-muted-foreground">{MEMBER_NAME_HELP[type]}</span>
              )}
            </div>

            {offered && (
              <div className="flex flex-col gap-3 rounded-xl border border-border bg-secondary p-3">
                <div className="flex items-center gap-3">
                  <Avatar name={offered.name} active={false} />
                  <div className="min-w-0">
                    <b className="block font-semibold break-words">{offered.name}</b>
                    <span className="text-sm text-muted-foreground">Desactivado · {titheCountText(offered.titheCount)}</span>
                  </div>
                </div>
                <Button
                  type="submit"
                  variant="outline"
                  size="lg"
                  formNoValidate
                  formAction={() => applyChange(operation(offered.id, 'activate'))}
                >
                  Volver a activarlo
                </Button>
              </div>
            )}

            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-sm font-medium">Tipo</legend>
              <div className="grid grid-cols-3 gap-2">
                {MEMBER_TYPES.map((option) => {
                  const Icon = MEMBER_TYPE_ICONS[option];
                  return (
                    <label
                      key={option}
                      className={cn(
                        'flex h-16 min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border text-[15px] md:flex-row md:gap-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/40 md:h-12 md:text-[15px]',
                        type === option
                          ? 'border-[1.5px] border-primary bg-accent font-semibold text-accent-foreground'
                          : 'border-input bg-card font-medium text-foreground',
                      )}
                    >
                      <input
                        type="radio"
                        name="type"
                        value={option}
                        defaultChecked={type === option}
                        onChange={() => setType(option)}
                        className="sr-only"
                      />
                      <Icon aria-hidden="true" className="size-5" />
                      {MEMBER_TYPE_LABELS[option]}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {member && claims && (
              <label className="flex items-start gap-3 rounded-xl border border-border bg-card p-3">
                <input type="hidden" name="claimShown" value="1" />
                <Checkbox
                  name="claim"
                  defaultChecked={Boolean(member.claimSince)}
                  aria-labelledby={`${id}-claim`}
                  aria-describedby={`${id}-claim-help`}
                  className="mt-0.5"
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <b id={`${id}-claim`} className="text-[15px] font-semibold">
                    Reclamo en trámite
                  </b>
                  <span id={`${id}-claim-help`} className="text-[13px] text-muted-foreground">
                    Márquelo cuando el miembro reclame por sus datos y quítelo cuando se resuelva.
                  </span>
                </span>
              </label>
            )}

            {member && (
              <div className="flex flex-col gap-3 border-t border-border pt-4">
                <span className="text-sm text-muted-foreground">
                  {member.active ? 'Tiene' : 'Desactivado. Tiene'} {titheCountText(member.titheCount)} en el libro
                  {member.active ? '; se conservan aunque lo desactive.' : '.'}
                </span>
                {member.active ? (
                  <Button type="button" variant="destructive-outline" size="lg" onClick={() => onDeactivate(member)}>
                    Desactivar miembro
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    variant="outline"
                    size="lg"
                    formNoValidate
                    formAction={() => applyChange(operation(member.id, 'activate'))}
                  >
                    Volver a activar
                  </Button>
                )}
                {change.error && (
                  <span role="alert" className="text-[13px] text-destructive">
                    {change.error}
                  </span>
                )}
              </div>
            )}
          </div>
          <footer className="flex gap-2 border-t border-border p-4 md:justify-end md:px-6">
            <Button type="submit" size="lg" disabled={busy} className="w-full md:w-auto">
              {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
              {pending ? 'Guardando…' : member ? 'Guardar cambios' : 'Agregar miembro'}
            </Button>
          </footer>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function operation(memberId: string, name: 'activate' | 'deactivate'): FormData {
  const data = new FormData();
  data.set('memberId', memberId);
  data.set('operation', name);
  return data;
}

export function ConfirmDeactivate({
  member,
  action,
  onCancel,
  onDone,
}: {
  member: MemberSummary;
  action: Action;
  onCancel: () => void;
  onDone: (savedId?: string) => void;
}) {
  const [state, submit, pending] = useFormAction(orOffline(action), { form: 'member-change' });
  useOnAccepted(state, () => onDone(state.savedId));

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent role="alertdialog" aria-label="Desactivar miembro" aria-labelledby={undefined} className="sm:max-w-sm">
        <DialogTitle className="[overflow-wrap:anywhere]">¿Desactivar a {member.name}?</DialogTitle>
        <DialogDescription>
          Ya no aparecerá al registrar un diezmo nuevo. Sus diezmos anteriores siguen en el libro y puede volver a
          activarlo cuando quiera.
        </DialogDescription>
        <form action={submit} className="flex flex-col gap-3">
          <input type="hidden" name="memberId" value={member.id} />
          {state.error && (
            <Alert variant="destructive" role="alert">
              {state.error}
            </Alert>
          )}
          <Button variant="destructive" size="lg" type="submit" name="operation" value="deactivate" disabled={pending}>
            Desactivar
          </Button>
          <Button variant="outline" size="lg" type="button" onClick={onCancel}>
            Cancelar
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
