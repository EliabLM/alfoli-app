'use client';

import { useActionState, useEffect, useMemo, useState } from 'react';
import { ChevronRight, Download, Loader2, Plus, Search, User, Users, X } from 'lucide-react';
import { findSameName, memberInitialsOf, searchMembers, type MemberType } from '@/domain/members';
import { dayLabel } from '@/domain/time';
import type { MemberSummary } from '@/server/treasury';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Segmented, segmentedItemClassName } from '@/components/ui/segmented';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { INITIAL_FORM_STATE, type FormState } from '../form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
export type MemberActions = { create: Action; update: Action; change: Action; load: () => Promise<MemberSummary[]> };

// Screens: "Miembros" of the Alfolí Design: rows with a chevron on a phone,
// a table on a laptop, and the form as a whole screen or a centered panel.
const TYPE_LABEL: Record<MemberType, string> = { PERSON: 'Persona', FAMILY: 'Familia' };

const titheCountText = (count: number) => `${count} ${count === 1 ? 'diezmo' : 'diezmos'}`;

/** Runs `onDone` once each time the action finishes without an error. */
function useOnDone(state: FormState, onDone: () => void) {
  useEffect(() => {
    if (state.done) onDone();
    // `onDone` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);
}

function Avatar({ name, active, className }: { name: string; active: boolean; className?: string }) {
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

type FormTarget = { member: MemberSummary } | { member: null; name: string };

/** The form to add or edit a member: the whole screen on a phone, a centered panel on a laptop. */
function MemberSheet({
  target,
  members,
  actions,
  onClose,
  onSaved,
  onDeactivate,
}: {
  target: FormTarget;
  members: MemberSummary[];
  actions: MemberActions;
  onClose: () => void;
  onSaved: (message: string) => void;
  onDeactivate: (member: MemberSummary) => void;
}) {
  const { member } = target;
  const [state, submit, pending] = useActionState(member ? actions.update : actions.create, INITIAL_FORM_STATE);
  const [change, applyChange, changing] = useActionState(actions.change, INITIAL_FORM_STATE);
  const [name, setName] = useState(member ? member.name : target.name);
  const [type, setType] = useState<MemberType>(member?.type ?? 'PERSON');
  const title = member ? 'Editar miembro' : 'Agregar miembro';
  useOnDone(state, () => onSaved(member ? 'Cambios guardados.' : 'Miembro agregado.'));
  useOnDone(change, () => onSaved('Miembro activado de nuevo.'));

  // The service refuses a repeated name; when the other member is deactivated,
  // the form offers to activate it instead of creating another.
  const same = state.error ? findSameName(members, name, member?.id) : null;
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
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Nombre como va en el libro
              <Input
                name="name"
                required
                autoComplete="off"
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Ana Gómez o García Pérez"
                aria-invalid={state.error ? true : undefined}
                className="h-12 md:h-11"
              />
              {state.error ? (
                <span role="alert" className="text-[13px] font-normal text-destructive">
                  {state.error}
                </span>
              ) : (
                <span className="text-[13px] font-normal text-muted-foreground">Si es familia, solo los apellidos.</span>
              )}
            </label>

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
              <div className="grid grid-cols-2 gap-2">
                {(['PERSON', 'FAMILY'] as const).map((option) => {
                  const Icon = option === 'PERSON' ? User : Users;
                  return (
                    <label
                      key={option}
                      className={cn(
                        'flex h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border text-base has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/40 md:h-12 md:text-[15px]',
                        type === option
                          ? 'border-[1.5px] border-primary bg-accent font-semibold text-accent-foreground'
                          : 'border-input bg-card font-medium text-foreground',
                      )}
                    >
                      <input
                        type="radio"
                        name="type"
                        value={option}
                        // Not `checked`: React resets the form after its action, even a refused
                        // one, and the reset goes back to the default. So the default follows.
                        defaultChecked={type === option}
                        onChange={() => setType(option)}
                        className="sr-only"
                      />
                      <Icon aria-hidden="true" className="size-5" />
                      {TYPE_LABEL[option]}
                    </label>
                  );
                })}
              </div>
            </fieldset>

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

/** The form data the change action reads for an activate or deactivate press. */
function operation(memberId: string, name: 'activate' | 'deactivate'): FormData {
  const data = new FormData();
  data.set('memberId', memberId);
  data.set('operation', name);
  return data;
}

function ConfirmDeactivate({
  member,
  action,
  onCancel,
  onDone,
}: {
  member: MemberSummary;
  action: Action;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  useOnDone(state, onDone);

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent role="alertdialog" aria-label="Desactivar miembro" aria-labelledby={undefined} className="sm:max-w-sm">
        <DialogTitle className="break-words">¿Desactivar a {member.name}?</DialogTitle>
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

/** Phone: a row per member; the treasurer taps it to edit. */
function MemberRow({ member, onEdit }: { member: MemberSummary; onEdit: (() => void) | null }) {
  const content = (
    <>
      <Avatar name={member.name} active={member.active} />
      <span className="flex min-w-0 flex-1 flex-col text-left">
        <span className="font-medium break-words">{member.name}</span>
        <span className="text-sm text-muted-foreground">
          {TYPE_LABEL[member.type]} · {titheCountText(member.titheCount)}
        </span>
      </span>
    </>
  );
  const row = 'flex min-h-16 w-full items-center gap-3 p-2.5';
  return (
    <li>
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Editar ${member.name}`}
          className={cn(row, 'outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/40')}
        >
          {content}
          <ChevronRight aria-hidden="true" className="size-[18px] flex-none text-muted-foreground" />
        </button>
      ) : (
        <div className={row}>{content}</div>
      )}
    </li>
  );
}

const th = 'border-b border-border px-4 py-2.5 text-left text-xs font-semibold tracking-[.04em] whitespace-nowrap text-muted-foreground uppercase';
const td = 'border-b border-border px-4 py-3 text-sm align-middle';

/** Laptop: the table of the Design. */
function MembersTable({ members, onEdit }: { members: MemberSummary[]; onEdit: ((member: MemberSummary) => void) | null }) {
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr>
          <th className={th}>Nombre</th>
          <th className={th}>Tipo</th>
          <th className={cn(th, 'text-right')}>Diezmos</th>
          <th className={th}>Último diezmo</th>
          <th className={th}>Estado</th>
          {onEdit && <th className={cn(th, 'text-right')}>Acciones</th>}
        </tr>
      </thead>
      <tbody>
        {members.map((member) => (
          <tr key={member.id}>
            <td className={td}>
              <div className="flex items-center gap-3">
                <Avatar name={member.name} active={member.active} />
                <b className="font-semibold break-words">{member.name}</b>
              </div>
            </td>
            <td className={td}>{TYPE_LABEL[member.type]}</td>
            <td className={cn(td, 'text-right tabular-nums')}>{member.titheCount}</td>
            <td className={cn(td, 'tabular-nums')}>{member.lastTitheOn ? dayLabel(member.lastTitheOn) : '—'}</td>
            <td className={td}>
              <Badge variant={member.active ? 'reconciled' : 'restricted'}>{member.active ? 'Activo' : 'Desactivado'}</Badge>
            </td>
            {onEdit && (
              <td className={cn(td, 'text-right')}>
                <Button variant="secondary" size="sm" type="button" onClick={() => onEdit(member)} aria-label={`Editar ${member.name}`}>
                  Editar
                </Button>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The Miembros screen: search while typing, Activos and Desactivados tabs, and the form to add or edit. */
export function MembersView({
  churchName,
  members: initialMembers,
  canWrite,
  actions,
}: {
  churchName: string;
  members: MemberSummary[];
  canWrite: boolean;
  actions: MemberActions;
}) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'active' | 'inactive'>('active');
  const [form, setForm] = useState<FormTarget | null>(null);
  const [confirming, setConfirming] = useState<MemberSummary | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // The list is the server's, asked for again after each change (see actions.ts).
  const [members, setMembers] = useState(initialMembers);
  useEffect(() => setMembers(initialMembers), [initialMembers]);
  const refresh = () => void actions.load().then(setMembers);

  const activeCount = members.filter((member) => member.active).length;
  const inactiveCount = members.length - activeCount;
  const found = useMemo(() => {
    const byId = new Map(members.map((member) => [member.id, member]));
    return searchMembers(members, query)
      .filter((member) => member.active === (tab === 'active'))
      .map((member) => byId.get(member.id)!);
  }, [members, query, tab]);
  const text = query.trim();
  /** Opens the form; the last message goes away so it does not cover the buttons of a phone. */
  const openForm = (target: FormTarget) => {
    setToast(null);
    setForm(target);
  };
  const closeAll = () => {
    setForm(null);
    setConfirming(null);
  };
  const addNew = () => openForm({ member: null, name: '' });
  const edit = canWrite ? (member: MemberSummary) => openForm({ member }) : null;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-0.5 md:gap-1">
          <span className="text-[13px] text-muted-foreground md:hidden">{churchName}</span>
          <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Miembros</h1>
          <p className="hidden text-sm text-muted-foreground md:block">
            Personas y familias a las que se les anotan diezmos, tal como van en el libro.
          </p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2.5">
            {/* Moved from the home page (issue 182): it is signed by whoever is added here. */}
            <Button asChild variant="outline" size="lg">
              <a href="/privacidad/plantilla">
                <Download aria-hidden="true" />
                Descargar plantilla de autorización
              </a>
            </Button>
            {members.length > 0 && (
              <Button type="button" size="lg" onClick={addNew} className="hidden md:inline-flex">
                <Plus aria-hidden="true" />
                Agregar miembro
              </Button>
            )}
          </div>
        )}
      </header>

      {!canWrite && <Alert variant="info">Usted consulta los miembros. Los agrega y edita el tesorero.</Alert>}

      {members.length === 0 ? (
        <Card className="mx-auto flex w-full max-w-md flex-col items-center gap-3 border-dashed px-5 py-8 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
            <Users aria-hidden="true" className="size-7" />
          </div>
          <h2 className="text-[22px] font-semibold">{canWrite ? 'Agregue a quienes diezman' : 'Todavía no hay miembros'}</h2>
          {canWrite && (
            <>
              <p className="text-[15px] leading-normal text-muted-foreground">
                Escríbalos tal como van en el libro de papel: «Ana Gómez» si es persona, «García Pérez» si es familia. No
                hace falta cédula ni teléfono.
              </p>
              <Button type="button" size="lg" onClick={addNew} className="mt-2 w-full">
                Agregar el primer miembro
              </Button>
            </>
          )}
        </Card>
      ) : (
        <>
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <label className="flex h-12 items-center gap-2 rounded-lg border border-input bg-card px-3 focus-within:border-primary focus-within:ring-[3px] focus-within:ring-ring/25 md:h-11 md:max-w-sm md:flex-1">
              <Search aria-hidden="true" className="size-[18px] flex-none text-muted-foreground" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar por nombre o apellido"
                aria-label="Buscar miembro"
                autoComplete="off"
                className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Borrar búsqueda"
                  onClick={() => setQuery('')}
                  className="flex size-8 flex-none items-center justify-center rounded-md text-muted-foreground hover:bg-secondary"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              )}
            </label>
            <Segmented role="tablist" aria-label="Estado" className="md:w-auto md:min-w-72">
              {(
                [
                  ['active', `Activos · ${activeCount}`],
                  ['inactive', `Desactivados · ${inactiveCount}`],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={tab === value}
                  onClick={() => setTab(value)}
                  className={segmentedItemClassName(tab === value)}
                >
                  {label}
                </button>
              ))}
            </Segmented>
            <span className="hidden text-sm text-muted-foreground md:inline md:ml-auto">
              {found.length} {found.length === 1 ? 'miembro' : 'miembros'}
            </span>
          </div>

          {found.length > 0 ? (
            <>
              <Card asChild className="md:hidden">
                <ul className="divide-y divide-secondary">
                  {found.map((member) => (
                    <MemberRow key={member.id} member={member} onEdit={edit && (() => edit(member))} />
                  ))}
                </ul>
              </Card>
              <Card className="hidden overflow-x-auto md:block">
                <MembersTable members={found} onEdit={edit} />
              </Card>
            </>
          ) : (
            <Card className="flex flex-col items-center gap-2 px-5 py-8 text-center">
              <Search aria-hidden="true" className="size-8 text-muted-foreground" strokeWidth={1.6} />
              <b className="text-[17px] break-words">
                {text ? `Ningún miembro se llama «${text}»` : tab === 'active' ? 'No hay miembros activos' : 'No hay miembros desactivados'}
              </b>
              {text && (
                <p className="text-sm text-muted-foreground">
                  Revise cómo lo escribió, mire en la otra pestaña o agréguelo como miembro nuevo.
                </p>
              )}
              {text && canWrite && (
                <Button type="button" size="lg" onClick={() => openForm({ member: null, name: text })} className="mt-2 max-w-full">
                  <span className="truncate">Agregar «{text}»</span>
                </Button>
              )}
            </Card>
          )}
          {tab === 'inactive' && (
            <p className="text-sm text-muted-foreground">
              Un miembro desactivado no aparece al registrar un diezmo nuevo. Sus diezmos anteriores siguen en el libro.
            </p>
          )}
        </>
      )}

      {canWrite && members.length > 0 && (
        <div className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 md:hidden">
          <Button type="button" size="lg" onClick={addNew} className="h-14 w-full shadow-[var(--shadow)]">
            <Plus aria-hidden="true" />
            Agregar miembro
          </Button>
        </div>
      )}

      {form && !confirming && (
        <MemberSheet
          key={form.member?.id ?? 'new'}
          target={form}
          members={members}
          actions={actions}
          onClose={() => setForm(null)}
          onSaved={(message) => {
            closeAll();
            setToast(message);
            refresh();
          }}
          onDeactivate={setConfirming}
        />
      )}
      {confirming && (
        <ConfirmDeactivate
          member={confirming}
          action={actions.change}
          onCancel={() => setConfirming(null)}
          onDone={() => {
            closeAll();
            setToast('Miembro desactivado. Su historial se conserva.');
            refresh();
          }}
        />
      )}
      {toast && (
        <Toast onClose={() => setToast(null)} className="bottom-[calc(10.5rem+env(safe-area-inset-bottom))] md:bottom-6">
          {toast}
        </Toast>
      )}
    </>
  );
}
