'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Check, ChevronDown, ChevronRight, ChevronUp, DollarSign, Mail, Pencil, User, X, type LucideIcon } from 'lucide-react';
import type { AuditIcon, AuditTone } from '@/domain/audit';
import { AUDIT_TOPICS, auditFiltersToQuery, offeredAuditFilters, readAuditFilters, type AuditFilters, type AuditTopic } from '@/domain/audit-filters';
import { activeRange } from '@/domain/date-filters';
import { dayHeading } from '@/domain/time';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { FilterBar, ListSection, NoResults, type Filter } from '../filter-bar';
import { NotLoaded } from '../load-state';
import { LoadMore, type Noun } from '../load-more';
import { usePages, type PagesRequest } from '../use-pages';
import { BackLink } from './back-link';
import { ChangesTable } from './changes';
import { OfflineNote } from './offline-note';
import type { AuditBook, AuditItem } from './items';

const ICON: Record<AuditIcon, LucideIcon> = { money: DollarSign, edit: Pencil, user: User, mail: Mail, void: X, check: Check };
const ICON_TONE: Record<AuditIcon, string> = {
  money: 'bg-accent text-accent-foreground',
  check: 'bg-accent text-accent-foreground',
  edit: 'bg-info-soft text-info',
  void: 'bg-destructive-soft text-destructive',
  user: 'bg-muted text-foreground',
  mail: 'bg-muted text-foreground',
};
const BADGE: Record<AuditTone, 'reconciled' | 'info' | 'negative' | 'restricted'> = {
  create: 'reconciled',
  edit: 'info',
  void: 'negative',
  other: 'restricted',
};

const ACTIONS_WITH_SUMMARY = new Set(['user.nameChanged', 'user.passwordChanged', 'user.passwordReset']);

function byDay(items: AuditItem[]): { day: string; dayText: string; items: AuditItem[] }[] {
  const days: { day: string; dayText: string; items: AuditItem[] }[] = [];
  for (const item of items) {
    const last = days[days.length - 1];
    if (last?.day === item.day) last.items.push(item);
    else days.push({ day: item.day, dayText: item.dayText, items: [item] });
  }
  return days;
}

function AuditList({ items, today, query, busy }: { items: AuditItem[]; today: string; query: string; busy: boolean }) {
  return (
    <div aria-busy={busy} className={cn('flex flex-col gap-3 md:hidden', busy && 'opacity-60')}>
      {byDay(items).map((day) => (
        <section key={day.day} aria-label={day.dayText} className="flex flex-col gap-2">
          <h3 className="font-sans text-xs font-semibold tracking-[0.04em] text-muted-foreground">{dayHeading(day.day, today)}</h3>
          <Card asChild className="divide-y divide-border px-1">
            <ul>
              {day.items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={query ? `/bitacora/${item.id}?${query}` : `/bitacora/${item.id}`}
                    className="flex min-h-16 items-center gap-3 rounded-xl p-2.5 outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/40"
                  >
                    <ToneIcon icon={item.icon} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[15px] leading-[1.35]">
                        <b className="font-semibold">{item.who}</b> {item.sentence}
                      </span>
                      {ACTIONS_WITH_SUMMARY.has(item.action) ? (
                        <span className="text-[13px] break-words text-muted-foreground">{item.summary}</span>
                      ) : (
                        <span className="truncate text-[13px] text-muted-foreground">{item.what}</span>
                      )}
                      {item.offline && <OfflineNote note={item.offline} />}
                    </span>
                    <span className="text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">{item.time}</span>
                    <ChevronRight aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ))}
    </div>
  );
}

function ToneIcon({ icon }: { icon: AuditIcon }) {
  const Icon = ICON[icon];
  return (
    <span className={cn('flex size-9 flex-none items-center justify-center rounded-[10px]', ICON_TONE[icon])}>
      <Icon aria-hidden="true" className="size-[18px]" />
    </span>
  );
}

function AuditTable({ items, busy }: { items: AuditItem[]; busy: boolean }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div aria-busy={busy} className={cn('hidden overflow-x-auto md:block', busy && 'opacity-60')}>
      <table className="w-full min-w-[880px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs font-semibold tracking-[0.04em] text-muted-foreground">
            {['CUÁNDO', 'QUIÉN', 'QUÉ HIZO', 'SOBRE QUÉ', 'QUÉ CAMBIÓ'].map((heading) => (
              <th key={heading} scope="col" className="px-4 py-2.5 font-semibold whitespace-nowrap">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const isOpen = open.has(item.id);
            const isNew = item.changes.length > 0 && item.changes.every((change) => change.before === null);
            return (
              <tr key={item.id} className="border-b border-border align-top last:border-b-0">
                <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                  <div className="flex flex-col gap-0.5">
                    <span>{item.dayText}</span>
                    <span className="text-[13px] text-muted-foreground">{item.time}</span>
                  </div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <div className="flex flex-col gap-0.5">
                    <b className="font-semibold">{item.who}</b>
                    {item.role && <span className="text-[13px] text-muted-foreground">{item.role}</span>}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-col items-start gap-1.5">
                    <Badge variant={BADGE[item.tone]} className="py-1">
                      {item.badge}
                    </Badge>
                    {item.offline && <OfflineNote note={item.offline} />}
                  </div>
                </td>
                <td className="px-4 py-3 break-words">{item.what}</td>
                <td className="min-w-[300px] px-4 py-3">
                  <div className="flex flex-col gap-2">
                    <span className="text-muted-foreground">{item.summary}</span>
                    {item.changes.length > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 self-start px-2.5 text-[13px] sm:h-8"
                        aria-expanded={isOpen}
                        onClick={() => toggle(item.id)}
                      >
                        {isOpen ? 'Ocultar' : isNew ? 'Ver cómo quedó' : 'Ver antes y después'}
                        {isOpen ? <ChevronUp aria-hidden="true" className="!size-3.5" /> : <ChevronDown aria-hidden="true" className="!size-3.5" />}
                      </Button>
                    )}
                    {isOpen && <ChangesTable changes={item.changes} />}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const RECORDS: Noun = ['registro', 'registros'];
const NO_RECORDS = 'Ningún registro coincide con los filtros.';

function filterFields(filters: AuditFilters, people: AuditBook['people'], today: string, change: (next: AuditFilters) => void): Filter[] {
  const { from, to, userId, topics = [] } = filters;
  return [
    {
      key: 'dates',
      label: 'Fechas',
      type: 'dates',
      range: { from, to },
      today,
      onChange: (range) => change({ ...filters, from: range.from, to: range.to }),
    },
    {
      key: 'who',
      label: 'Quién',
      type: 'options',
      options: people.map((person) => ({ value: person.id, label: person.name })),
      selected: userId ? [userId] : [],
      sheet: 'chips',
      onChange: ([next]) => change({ ...filters, userId: next }),
    },
    {
      key: 'topics',
      label: 'Sobre qué',
      type: 'options',
      options: AUDIT_TOPICS.map((topic) => ({ value: topic.id, label: topic.name })),
      selected: topics,
      multiple: true,
      sheet: 'chips',
      onChange: (next) => change({ ...filters, topics: next as AuditTopic[] }),
    },
  ];
}

export function AuditView({
  churchName,
  today,
  initial,
  load,
}: {
  churchName: string;
  today: string;
  initial: AuditBook;
  load: (request: PagesRequest) => Promise<AuditBook>;
}) {
  const params = useSearchParams();
  const pathname = usePathname();
  const asked = readAuditFilters(params);
  const { data: book, filtering: waiting, status, retry, more, moreStatus } = usePages(initial, load, auditFiltersToQuery(asked));
  const filters = offeredAuditFilters(asked, book.people);
  const range = activeRange(book.filters);
  const filtered = Boolean(range.from || range.to || book.filters.userId || book.filters.topics);
  const { rows, total } = book.page;
  const setFilters = (next: AuditFilters) => {
    const query = auditFiltersToQuery(next);
    window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname);
  };
  const clear = () => setFilters({});

  return (
    <>
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          <BackLink href="/mas" label="Volver a Más" />
          <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Bitácora</h1>
        </div>
        <p className="text-sm leading-normal text-muted-foreground">
          Quién hizo qué y cuándo en {churchName}. Lo más reciente arriba; nada de aquí se puede borrar.
        </p>
      </header>

      {status !== 'ready' ? (
        <Card className="px-4">
          <NotLoaded reloading={{ status, retry }} what="los registros" />
        </Card>
      ) : total === 0 && !filtered && !waiting ? (
        <Card className="px-5 py-8 text-center text-[15px] text-muted-foreground">Todavía no hay nada en la bitácora.</Card>
      ) : (
        <ListSection titleId="records-title">
          <FilterBar
            title="Registros"
            titleId="records-title"
            groupLabel="Filtros de la bitácora"
            sheetTitle="Filtrar la bitácora"
            filters={filterFields(filters, book.people, today, setFilters)}
            shown={rows.length}
            total={total}
            noun={RECORDS}
            waiting={waiting}
            onClear={clear}
          />
          {total === 0 && !waiting ? (
            <NoResults title={NO_RECORDS} onClear={clear} />
          ) : (
            <>
              <AuditList items={rows} today={today} query={book.query} busy={waiting} />
              <AuditTable items={rows} busy={waiting} />
            </>
          )}
          {!waiting && (
            <LoadMore
              shown={rows.length}
              total={total}
              noun={RECORDS}
              filtered={filtered}
              status={moreStatus}
              onMore={more}
              className="md:border-t md:border-border md:px-4 md:py-4"
            />
          )}
        </ListSection>
      )}
    </>
  );
}
