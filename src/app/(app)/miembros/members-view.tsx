'use client';

import { useActionState, useEffect, useMemo, useState } from 'react';
import { searchMembers, type Member, type MemberType } from '@/domain/members';
import { INITIAL_FORM_STATE, type FormState } from '../form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
export type MemberActions = { create: Action; update: Action; change: Action };

// Screens: "Miembros" of the Alfolí Design (desktop and phone). Tokens: 44 px
// touch targets, 16 px in fields (no zoom on a phone), 10 px radius, green #1F5C45.
const FIELD =
  'block h-12 w-full min-w-0 rounded-[10px] border border-[#8C877B] bg-white px-3 text-base text-[#1C1A17] outline-none focus:border-[#1F5C45] focus:ring-2 focus:ring-[#1F5C45]/25';
const BUTTON = 'h-11 rounded-[10px] px-[18px] text-[15px] font-semibold disabled:opacity-60';
const PRIMARY = `${BUTTON} bg-[#1F5C45] text-white hover:bg-[#184A38]`;
const SECONDARY = `${BUTTON} bg-[#EFEDE6] text-[#1C1A17] hover:bg-[#E2DFD6]`;
const OUTLINE = `${BUTTON} border border-[#8C877B] bg-white text-[#1C1A17] hover:bg-[#EFEDE6]`;
const DANGER = `${BUTTON} bg-[#B42318] text-white hover:bg-[#8E1C12]`;
const TYPE_LABEL: Record<MemberType, string> = { PERSON: 'Persona', FAMILY: 'Familia' };

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toLocaleUpperCase('es'))
    .join('');
}

function ErrorMessage({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-[10px] bg-[#FDECEA] px-3 py-2 text-sm text-[#B42318]">
      {error}
    </p>
  );
}

/** Runs `onDone` once each time the action finishes without an error. */
function useOnDone(state: FormState, onDone: () => void) {
  useEffect(() => {
    if (state.done) onDone();
    // `onDone` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);
}

type FormTarget = { member: Member } | { member: null; name: string };

function MemberDialog({
  target,
  actions,
  onClose,
  onSaved,
  onDeactivate,
}: {
  target: FormTarget;
  actions: MemberActions;
  onClose: () => void;
  onSaved: (message: string) => void;
  onDeactivate: (member: Member) => void;
}) {
  const { member } = target;
  const [state, submit, pending] = useActionState(member ? actions.update : actions.create, INITIAL_FORM_STATE);
  const [reactivation, reactivate, reactivating] = useActionState(actions.change, INITIAL_FORM_STATE);
  const [type, setType] = useState<MemberType>(member?.type ?? 'PERSON');
  const title = member ? 'Editar miembro' : 'Agregar miembro';
  useOnDone(state, () => onSaved(member ? 'Cambios guardados' : 'Miembro agregado'));
  useOnDone(reactivation, () => onSaved('Miembro activado de nuevo'));

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-[#1C1A17]/50 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-dvh w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
      >
        <header className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            type="button"
            aria-label="Cerrar sin guardar"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-[10px] hover:bg-[#EFEDE6]"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <form action={submit} className="mt-4 space-y-4">
          {member && <input type="hidden" name="memberId" value={member.id} />}
          <label className="block text-sm font-medium">
            Nombre como va en el libro
            <input
              name="name"
              required
              maxLength={80}
              autoComplete="off"
              autoFocus
              defaultValue={member ? member.name : target.name}
              placeholder="Ana Gómez o García Pérez"
              className={`mt-1 ${FIELD}`}
            />
            <span className="mt-1 block text-xs font-normal text-[#605B52]">Si es familia, solo los apellidos.</span>
          </label>
          <fieldset>
            <legend className="text-sm font-medium">Tipo</legend>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {(['PERSON', 'FAMILY'] as const).map((option) => (
                <label
                  key={option}
                  className={`flex h-12 cursor-pointer items-center justify-center rounded-[10px] border text-[15px] font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#1F5C45]/40 ${
                    type === option
                      ? 'border-[#1F5C45] bg-[#E4EFE9] text-[#1F5C45]'
                      : 'border-[#8C877B] bg-white text-[#1C1A17]'
                  }`}
                >
                  <input
                    type="radio"
                    name="type"
                    value={option}
                    checked={type === option}
                    onChange={() => setType(option)}
                    className="sr-only"
                  />
                  {TYPE_LABEL[option]}
                </label>
              ))}
            </div>
          </fieldset>
          <ErrorMessage error={state.error} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onClose} className={OUTLINE}>
              Cancelar
            </button>
            <button type="submit" disabled={pending} className={PRIMARY}>
              {pending ? 'Guardando…' : member ? 'Guardar cambios' : 'Agregar miembro'}
            </button>
          </div>
        </form>
        {member && (
          <form action={reactivate} className="mt-4 space-y-2 border-t border-[#EFEDE6] pt-4">
            <input type="hidden" name="memberId" value={member.id} />
            <p className="text-sm text-[#605B52]">
              {member.active
                ? 'Si deja de diezmar, desactívelo: sus diezmos anteriores siguen en el libro.'
                : 'Desactivado: no aparece al registrar un diezmo nuevo. Sus diezmos anteriores siguen en el libro.'}
            </p>
            <ErrorMessage error={reactivation.error} />
            {member.active ? (
              <button type="button" onClick={() => onDeactivate(member)} className={OUTLINE}>
                Desactivar miembro
              </button>
            ) : (
              <button type="submit" name="operation" value="activate" disabled={reactivating} className={OUTLINE}>
                Volver a activar
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

function ConfirmDeactivate({
  member,
  action,
  onCancel,
  onDone,
}: {
  member: Member;
  action: Action;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  useOnDone(state, onDone);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#1C1A17]/50 p-4">
      <div role="alertdialog" aria-label="Desactivar miembro" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
        <h2 className="text-lg font-semibold break-words">¿Desactivar a {member.name}?</h2>
        <p className="mt-2 text-sm text-[#605B52]">
          Ya no aparecerá al registrar un diezmo nuevo. Sus diezmos anteriores siguen en el libro y puede volver a
          activarlo cuando quiera.
        </p>
        <form action={submit} className="mt-4 space-y-3">
          <input type="hidden" name="memberId" value={member.id} />
          <ErrorMessage error={state.error} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onCancel} className={OUTLINE}>
              Cancelar
            </button>
            <button type="submit" name="operation" value="deactivate" disabled={pending} className={DANGER}>
              Desactivar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function MemberRow({ member, onEdit }: { member: Member; onEdit: (() => void) | null }) {
  const tone = member.active ? 'bg-[#E4EFE9] text-[#1F5C45]' : 'bg-[#EFEDE6] text-[#605B52]';
  return (
    <li className="flex min-h-16 items-center gap-3 px-3 py-2">
      <div
        aria-hidden="true"
        className={`flex h-10 w-10 flex-none items-center justify-center rounded-full text-sm font-bold ${tone}`}
      >
        {initials(member.name)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-medium break-words">{member.name}</div>
        <div className="text-sm text-[#605B52]">{TYPE_LABEL[member.type]}</div>
      </div>
      <span className={`hidden rounded-full px-2.5 py-1 text-xs font-semibold sm:inline ${tone}`}>
        {member.active ? 'Activo' : 'Desactivado'}
      </span>
      {onEdit && (
        <button type="button" onClick={onEdit} aria-label={`Editar ${member.name}`} className={SECONDARY}>
          Editar
        </button>
      )}
    </li>
  );
}

/** The Miembros screen: search while typing, Activos and Desactivados tabs, and the form to add or edit. */
export function MembersView({
  members,
  canWrite,
  actions,
}: {
  members: Member[];
  canWrite: boolean;
  actions: MemberActions;
}) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'active' | 'inactive'>('active');
  const [form, setForm] = useState<FormTarget | null>(null);
  const [confirming, setConfirming] = useState<Member | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const activeCount = members.filter((member) => member.active).length;
  const inactiveCount = members.length - activeCount;
  const found = useMemo(
    () => searchMembers(members, query).filter((member) => member.active === (tab === 'active')),
    [members, query, tab],
  );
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

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">Miembros</h1>
          <p className="mt-1 text-[#605B52]">Personas y familias a las que se les anotan diezmos, tal como van en el libro.</p>
        </div>
        {canWrite && members.length > 0 && (
          <button type="button" onClick={() => openForm({ member: null, name: '' })} className={PRIMARY}>
            Agregar miembro
          </button>
        )}
      </div>

      {!canWrite && (
        <p className="mt-4 rounded-[10px] bg-[#EFEDE6] px-3 py-2 text-sm text-[#605B52]">
          Usted consulta los miembros. Los agrega y edita el tesorero.
        </p>
      )}

      {members.length === 0 ? (
        <section className="mt-6 rounded-xl border border-[#E2DFD6] bg-white p-6 text-center">
          <h2 className="text-lg font-semibold">{canWrite ? 'Agregue a quienes diezman' : 'Todavía no hay miembros'}</h2>
          {canWrite && (
            <>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#605B52]">
                Escríbalos tal como van en el libro de papel: «Ana Gómez» si es persona, «García Pérez» si es familia. No
                hace falta cédula ni teléfono.
              </p>
              <button type="button" onClick={() => openForm({ member: null, name: '' })} className={`mt-4 ${PRIMARY}`}>
                Agregar el primer miembro
              </button>
            </>
          )}
        </section>
      ) : (
        <>
          <div className="mt-6 space-y-3">
            <label className="flex h-12 items-center gap-2 rounded-[10px] border border-[#8C877B] bg-white px-3 focus-within:border-[#1F5C45] focus-within:ring-2 focus-within:ring-[#1F5C45]/25">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#605B52" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar por nombre o apellido"
                aria-label="Buscar miembro"
                autoComplete="off"
                className="h-full min-w-0 flex-1 bg-transparent text-base outline-none"
              />
            </label>
            <div role="tablist" aria-label="Estado" className="grid grid-cols-2 gap-1 rounded-[10px] bg-[#EFEDE6] p-1">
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
                  className={`h-11 rounded-lg text-[15px] font-semibold ${
                    tab === value ? 'bg-white text-[#1F5C45] shadow-sm' : 'text-[#605B52]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {found.length > 0 ? (
            <ul className="mt-4 divide-y divide-[#EFEDE6] rounded-xl border border-[#E2DFD6] bg-white">
              {found.map((member) => (
                <MemberRow
                  key={member.id}
                  member={member}
                  onEdit={canWrite ? () => openForm({ member }) : null}
                />
              ))}
            </ul>
          ) : (
            <div className="mt-4 rounded-xl border border-[#E2DFD6] bg-white p-6 text-center">
              <b className="break-words">
                {text ? `Ningún miembro se llama «${text}»` : tab === 'active' ? 'No hay miembros activos' : 'No hay miembros desactivados'}
              </b>
              {text && <p className="mt-1 text-sm text-[#605B52]">Revise cómo lo escribió o mire en la otra pestaña.</p>}
              {text && canWrite && (
                <button type="button" onClick={() => openForm({ member: null, name: text })} className={`mt-3 ${PRIMARY}`}>
                  Agregar «{text}»
                </button>
              )}
            </div>
          )}
          {tab === 'inactive' && (
            <p className="mt-3 text-sm text-[#605B52]">
              Un miembro desactivado no aparece al registrar un diezmo nuevo. Sus diezmos anteriores siguen en el libro.
            </p>
          )}
        </>
      )}

      {form && !confirming && (
        <MemberDialog
          key={form.member?.id ?? 'new'}
          target={form}
          actions={actions}
          onClose={() => setForm(null)}
          onSaved={(message) => {
            closeAll();
            setToast(message);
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
            setToast('Miembro desactivado');
          }}
        />
      )}
      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-[10px] bg-[#1C1A17] px-4 py-3 text-sm text-white"
        >
          {toast}
          <button type="button" onClick={() => setToast(null)} className="h-11 px-2 font-semibold underline">
            Cerrar
          </button>
        </div>
      )}
    </>
  );
}
