'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';
import { ChevronRight, Download, Pencil, Plus, Users } from 'lucide-react';
import { memberFiltersToQuery, readMemberFilters, type MemberFilters, type MemberStatus } from '@/domain/member-filters';
import type { MemberCounts } from '@/domain/member-page';
import { MEMBER_TYPE_LABELS } from '@/domain/members';
import { formatPesos } from '@/domain/money';
import { placeSaved, type Further } from '@/domain/pagination';
import { withQuery } from '@/domain/query-filters';
import { dayLabel } from '@/domain/time';
import type { MemberSummary } from '@/server/treasury';
import { usePages, type PagesRequest } from '../use-pages';
import type { MemberBook } from './items';
import { Avatar, ConfirmDeactivate, MemberSheet, titheCountText, type FormTarget, type MemberFormActions } from './member-form';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { FilterBar, ListSection, NoResults, type Filter } from '../filter-bar';
import { NotLoaded } from '../load-state';
import { TableDownload } from '../table-download';
import { gapNote, LoadMore, type Noun } from '../load-more';
import type { PrintOutcome } from '../print-outcome';

export type MemberActions = MemberFormActions & {
  page: (request: PagesRequest) => Promise<MemberBook>;
};

const totalText = (total: bigint) => (total === 0n ? '—' : formatPesos(total));

const historyPath = (id: string, query: string) => (query ? `/miembros/${id}?${query}` : `/miembros/${id}`);

const CLAIM_BADGE = 'Reclamo en trámite';

type ListProps = { query: string; claims: boolean; newId?: string };

function MemberRow({ member, query, onEdit, claims, newId }: ListProps & { member: MemberSummary; onEdit: (() => void) | null }) {
  return (
    <li className={cn('flex items-stretch first:rounded-t-[inherit] last:rounded-b-[inherit]', member.id === newId && 'bg-new-row')}>
      <Link
        href={historyPath(member.id, query)}
        className="flex min-h-16 min-w-0 flex-1 items-center gap-3 p-2.5 outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/40"
      >
        <Avatar name={member.name} active={member.active} />
        <span className="flex min-w-0 flex-1 flex-col text-left">
          <span className="font-medium break-words">{member.name}</span>
          <span className="text-sm text-muted-foreground">
            {MEMBER_TYPE_LABELS[member.type]} · {titheCountText(member.titheCount)}
          </span>
          {claims && member.claimSince && <Badge variant="pending" className="mt-1 self-start">{CLAIM_BADGE}</Badge>}
        </span>
        <span className="flex-none text-right font-semibold whitespace-nowrap tabular-nums">{totalText(member.total)}</span>
        <ChevronRight aria-hidden="true" className="size-[18px] flex-none text-muted-foreground" />
      </Link>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Editar ${member.name}`}
          className="flex w-12 flex-none items-center justify-center border-l border-border text-muted-foreground outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <Pencil aria-hidden="true" className="size-[18px]" />
        </button>
      )}
    </li>
  );
}

const th = 'border-b border-border px-4 py-2.5 text-left text-xs font-semibold tracking-[.04em] whitespace-nowrap text-muted-foreground uppercase';
const td = 'border-b border-border px-4 py-3 text-sm align-middle';

type TableProps = ListProps & { members: MemberSummary[]; further?: Further<MemberSummary>; onEdit: ((member: MemberSummary) => void) | null };

function MembersTable({ members, further, query, onEdit, claims, newId }: TableProps) {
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
        {(further ? [...members, further.row] : members).map((member) => {
          const line = (
          <tr key={member.id} className={cn('relative hover:bg-secondary', member.id === newId && 'bg-new-row')}>
            <td className={td}>
              <div className="flex items-center gap-3">
                <Avatar name={member.name} active={member.active} />
                <Link
                  href={historyPath(member.id, query)}
                  className="break-words text-primary outline-none after:absolute after:inset-0 hover:underline focus-visible:underline"
                >
                  <b className="font-semibold">{member.name}</b>
                </Link>
              </div>
            </td>
            <td className={td}>{MEMBER_TYPE_LABELS[member.type]}</td>
            <td className={cn(td, 'text-right tabular-nums')}>{member.titheCount}</td>
            <td className={cn(td, 'tabular-nums')}>{member.lastTitheOn ? dayLabel(member.lastTitheOn) : '—'}</td>
            <td className={cn(td, 'text-right font-semibold tabular-nums')}>{totalText(member.total)}</td>
            <td className={td}>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant={member.active ? 'reconciled' : 'restricted'}>{member.active ? 'Activo' : 'Desactivado'}</Badge>
                {claims && member.claimSince && <Badge variant="pending">{CLAIM_BADGE}</Badge>}
              </div>
            </td>
            {onEdit && (
              <td className={cn(td, 'text-right')}>
                <Button variant="secondary" size="sm" type="button" onClick={() => onEdit(member)} aria-label={`Editar ${member.name}`} className="relative z-10">
                  Editar
                </Button>
              </td>
            )}
          </tr>
          );
          if (member !== further?.row) return line;
          return (
            <Fragment key={member.id}>
              <tr>
                <td colSpan={onEdit ? 7 : 6} className={cn(td, 'text-center text-muted-foreground')}>
                  {gapNote(further.skipped, MEMBERS)}
                </td>
              </tr>
              {line}
            </Fragment>
          );
        })}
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
  authorizationTemplate = true,
  claims = false,
  downloadable = false,
  print,
}: {
  churchName: string;
  initial: MemberBook;
  canWrite: boolean;
  actions: MemberActions;
  authorizationTemplate?: boolean;
  claims?: boolean;
  downloadable?: boolean;
  print?: (query: string) => Promise<PrintOutcome>;
}) {
  const [form, setForm] = useState<FormTarget | null>(null);
  const [confirming, setConfirming] = useState<MemberSummary | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [newId, setNewId] = useState<string>();
  const filters = useMemberFilters();
  const { data: book, filtering, status, retry, reload, more, moreStatus } = usePages<MemberSummary, MemberBook>(initial, actions.page, filters.query);
  const waiting = filtering || filters.typing;
  const { rows, total } = book.page;
  const { listed, further, shown, apartId } = placeSaved(rows, book.saved);
  const highlighted = apartId ?? newId;
  const showSaved = (savedId?: string) => {
    setNewId(savedId);
    reload(savedId);
  };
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
  const filterBar = (besideTitle?: ReactNode) => (
    <FilterBar
      inline
      title="Lista"
      titleId="members-title"
      filters={filterFields(filters, book.counts)}
      shown={shown}
      total={total}
      noun={MEMBERS}
      waiting={waiting}
      onClear={filters.clear}
      besideTitle={besideTitle}
    />
  );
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
            {authorizationTemplate && (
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
            )}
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
            {downloadable ? (
              <TableDownload
                href={withQuery('/miembros/descargar', filters.query)}
                fileName={`${churchName}-Miembros.xlsx`}
                disabled={waiting || total === 0}
                print={print && (() => print(filters.query))}
              >
                {filterBar}
              </TableDownload>
            ) : (
              filterBar()
            )}
            {total === 0 && !waiting ? (
              <NoResults title={NOBODY} onClear={filters.clear}>
                {text && canWrite && (
                  <Button type="button" variant="outline" onClick={() => openForm({ member: null, name: text })} className="max-w-full">
                    <span className="truncate">Agregar «{text}»</span>
                  </Button>
                )}
              </NoResults>
            ) : (
              listed.length > 0 && (
                <div aria-busy={waiting} className={cn(waiting && 'opacity-60')}>
                  <Card asChild className="md:hidden">
                    <ul className="divide-y divide-border">
                      {listed.map((member) => (
                        <MemberRow key={member.id} member={member} query={filters.query} onEdit={edit && (() => edit(member))} claims={claims} newId={highlighted} />
                      ))}
                      {further && (
                        <>
                          <li className="p-3 text-center text-sm text-muted-foreground">{gapNote(further.skipped, MEMBERS)}</li>
                          <MemberRow member={further.row} query={filters.query} onEdit={edit && (() => edit(further.row))} claims={claims} newId={highlighted} />
                        </>
                      )}
                    </ul>
                  </Card>
                  <div className="hidden overflow-x-auto md:block">
                    <MembersTable members={listed} further={further} query={filters.query} onEdit={edit} claims={claims} newId={highlighted} />
                  </div>
                </div>
              )
            )}
            {!waiting && (
              <LoadMore
                shown={shown}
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
            showSaved(savedId);
          }}
          onDeactivate={setConfirming}
          claims={claims}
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
            showSaved(savedId);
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
