'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useId, useState } from 'react';
import { ChevronRight, Download, Loader2, Plus, Users } from 'lucide-react';
import { memberFiltersToQuery, readMemberFilters, type MemberFilters, type MemberStatus } from '@/domain/member-filters';
import type { MemberCounts } from '@/domain/member-page';
import { findSameName, MEMBER_TYPE_LABELS, MEMBER_TYPES, memberInitialsOf, type MemberType } from '@/domain/members';
import { MEMBER_NAME_HELP } from './member-name-help';
import { MEMBER_TYPE_ICONS } from './member-type-icons';
import { formatPesos } from '@/domain/money';
import { dayLabel } from '@/domain/time';
import type { MemberSummary } from '@/server/treasury';
import { useFormAction } from '../use-form-action';
import { useOnAccepted } from '../use-on-answer';
import { usePages, type PagesRequest } from '../use-pages';
import type { MemberBook } from './items';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { FilterBar, ListSection, NoResults, type Filter } from '../filter-bar';
import type { FormState } from '../form-state';
import { NotLoaded } from '../load-state';
import { LoadMore, type Noun } from '../load-more';
import { orOffline } from '../or-offline';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
export type MemberActions = {
  create: Action;
  update: Action;
  change: Action;
  load: () => Promise<MemberSummary[]>;
  page: (request: PagesRequest) => Promise<MemberBook>;
};

const totalText = (total: bigint) => (total === 0n ? '—' : formatPesos(total));

const titheCountText = (count: number) => `${count} ${count === 1 ? 'diezmo' : 'diezmos'}`;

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

function MemberSheet({
  target,
  actions,
  onClose,
  onSaved,
  onDeactivate,
}: {
  target: FormTarget;
  actions: MemberActions;
  onClose: () => void;
  onSaved: (message: string, savedId?: string) => void;
  onDeactivate: (member: MemberSummary) => void;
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

function ConfirmDeactivate({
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

function MemberRow({ member, onEdit }: { member: MemberSummary; onEdit: (() => void) | null }) {
  const content = (
    <>
      <Avatar name={member.name} active={member.active} />
      <span className="flex min-w-0 flex-1 flex-col text-left">
        <span className="font-medium break-words">{member.name}</span>
        <span className="text-sm text-muted-foreground">
          {MEMBER_TYPE_LABELS[member.type]} · {titheCountText(member.titheCount)}
        </span>
      </span>
      <span className="flex-none text-right font-semibold whitespace-nowrap tabular-nums">{totalText(member.total)}</span>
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

function MembersTable({ members, onEdit }: { members: MemberSummary[]; onEdit: ((member: MemberSummary) => void) | null }) {
  return (
    <table className="w-full border-collapse [&_tbody_tr:last-child_td]:border-b-0">
      <thead>
        <tr>
          <th className={th}>Nombre</th>
          <th className={th}>Tipo</th>
          <th className={cn(th, 'text-right')}>Diezmos</th>
          <th className={th}>Último diezmo</th>
          <th className={cn(th, 'text-right')}>Total</th>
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
            <td className={td}>{MEMBER_TYPE_LABELS[member.type]}</td>
            <td className={cn(td, 'text-right tabular-nums')}>{member.titheCount}</td>
            <td className={cn(td, 'tabular-nums')}>{member.lastTitheOn ? dayLabel(member.lastTitheOn) : '—'}</td>
            <td className={cn(td, 'text-right font-semibold tabular-nums')}>{totalText(member.total)}</td>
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

const MEMBERS: Noun = ['miembro', 'miembros'];
const NOBODY = 'Ningún miembro coincide con la búsqueda.';
const TYPING_PAUSE = 250;

function useMemberFilters() {
  const pathname = usePathname();
  const asked = readMemberFilters(useSearchParams());
  const address = asked.search ?? '';
  const [search, setSearch] = useState({ address, sent: address, text: address });
  if (search.address !== address) {
    setSearch({ address, sent: address, text: address === search.sent ? search.text : address });
  }

  const change = useCallback(
    ({ search: text = '', status }: MemberFilters) => {
      setSearch((current) => ({ ...current, sent: text, text }));
      const query = memberFiltersToQuery({ search: text, status });
      window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname);
    },
    [pathname],
  );

  const typing = search.text !== search.sent;
  useEffect(() => {
    if (!typing) return;
    const timer = setTimeout(() => change({ search: search.text, status: asked.status }), TYPING_PAUSE);
    return () => clearTimeout(timer);
  }, [typing, search.text, asked.status, change]);

  return {
    text: search.text,
    status: asked.status,
    query: memberFiltersToQuery(asked),
    typing,
    type: (text: string) => setSearch((current) => ({ ...current, text })),
    pick: (status?: MemberStatus) => change({ search: search.text, status }),
    clear: () => change({}),
  };
}

function filterFields(filters: ReturnType<typeof useMemberFilters>, counts: MemberCounts): Filter[] {
  return [
    { key: 'search', label: 'Buscar por nombre o apellido', type: 'search', value: filters.text, onChange: filters.type },
    {
      key: 'status',
      label: 'Estado',
      type: 'options',
      all: 'Todos',
      allCount: counts.all,
      options: [
        { value: 'ACTIVE', label: 'Activos', count: counts.active },
        { value: 'INACTIVE', label: 'Desactivados', count: counts.inactive },
      ],
      selected: filters.status ? [filters.status] : [],
      sheet: 'chips',
      onChange: ([status]) => filters.pick(status as MemberStatus | undefined),
    },
  ];
}

export function MembersView({
  churchName,
  initial,
  canWrite,
  actions,
}: {
  churchName: string;
  initial: MemberBook;
  canWrite: boolean;
  actions: MemberActions;
}) {
  const [form, setForm] = useState<FormTarget | null>(null);
  const [confirming, setConfirming] = useState<MemberSummary | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const filters = useMemberFilters();
  const { data: book, filtering, status, retry, reload, more, moreStatus } = usePages<MemberSummary, MemberBook>(initial, actions.page, filters.query);
  const waiting = filtering || filters.typing;
  const { rows, total } = book.page;
  const filtered = Object.values(readMemberFilters(new URLSearchParams(book.query))).some((value) => value.trim());
  const hasMembers = book.memberCount > 0;
  const text = filters.text.trim();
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
            Personas, familias y empresas a las que se les anotan diezmos, tal como van en el libro.
          </p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2.5">
            <Button
              asChild
              variant="outline"
              size="lg"
              className="max-[375px]:h-auto max-[375px]:min-h-12 max-[375px]:max-w-full max-[375px]:shrink max-[375px]:py-2 max-[375px]:text-center max-[375px]:whitespace-normal"
            >
              <a href="/privacidad/plantilla">
                <Download aria-hidden="true" />
                Descargar plantilla de autorización
              </a>
            </Button>
            {hasMembers && (
              <Button type="button" size="lg" onClick={addNew} className="hidden md:inline-flex">
                <Plus aria-hidden="true" />
                Agregar miembro
              </Button>
            )}
          </div>
        )}
      </header>

      {!canWrite && <Alert variant="info">Usted consulta los miembros. Los agrega y edita el tesorero.</Alert>}

      {status !== 'ready' ? (
        <Card className="px-4">
          <NotLoaded reloading={{ status, retry }} what="los miembros" />
        </Card>
      ) : !hasMembers ? (
        <Card className="mx-auto flex w-full max-w-md flex-col items-center gap-3 border-dashed px-5 py-8 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
            <Users aria-hidden="true" className="size-7" />
          </div>
          <h2 className="text-[22px] font-semibold">{canWrite ? 'Agregue a quienes diezman' : 'Todavía no hay miembros'}</h2>
          {canWrite && (
            <>
              <p className="text-[15px] leading-normal text-muted-foreground">
                Escríbalos tal como van en el libro de papel: «Ana Gómez» si es persona, «García Pérez» si es familia, «Ferretería El
                Tornillo» si es empresa. No hace falta cédula ni teléfono.
              </p>
              <Button type="button" size="lg" onClick={addNew} className="mt-2 w-full">
                Agregar el primer miembro
              </Button>
            </>
          )}
        </Card>
      ) : (
        <>
          <ListSection titleId="members-title">
            <FilterBar
              inline
              title="Lista"
              titleId="members-title"
              filters={filterFields(filters, book.counts)}
              shown={rows.length}
              total={total}
              noun={MEMBERS}
              waiting={waiting}
              onClear={filters.clear}
            />
            {total === 0 && !waiting ? (
              <NoResults title={NOBODY} onClear={filters.clear}>
                {text && canWrite && (
                  <Button type="button" variant="outline" onClick={() => openForm({ member: null, name: text })} className="max-w-full">
                    <span className="truncate">Agregar «{text}»</span>
                  </Button>
                )}
              </NoResults>
            ) : (
              rows.length > 0 && (
                <div aria-busy={waiting} className={cn(waiting && 'opacity-60')}>
                  <Card asChild className="md:hidden">
                    <ul className="divide-y divide-border">
                      {rows.map((member) => (
                        <MemberRow key={member.id} member={member} onEdit={edit && (() => edit(member))} />
                      ))}
                    </ul>
                  </Card>
                  <div className="hidden overflow-x-auto md:block">
                    <MembersTable members={rows} onEdit={edit} />
                  </div>
                </div>
              )
            )}
            {!waiting && (
              <LoadMore
                shown={rows.length}
                total={total}
                noun={MEMBERS}
                filtered={filtered}
                status={moreStatus}
                onMore={more}
                className="md:border-t md:border-border md:px-4 md:py-4"
              />
            )}
          </ListSection>
          {filters.status === 'INACTIVE' && (
            <p className="text-sm text-muted-foreground">
              Un miembro desactivado no aparece al registrar un diezmo nuevo. Sus diezmos anteriores siguen en el libro.
            </p>
          )}
        </>
      )}

      {canWrite && hasMembers && (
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
          actions={actions}
          onClose={() => setForm(null)}
          onSaved={(message, savedId) => {
            closeAll();
            setToast(message);
            reload(savedId);
          }}
          onDeactivate={setConfirming}
        />
      )}
      {confirming && (
        <ConfirmDeactivate
          member={confirming}
          action={actions.change}
          onCancel={() => setConfirming(null)}
          onDone={(savedId) => {
            closeAll();
            setToast('Miembro desactivado. Su historial se conserva.');
            reload(savedId);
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
