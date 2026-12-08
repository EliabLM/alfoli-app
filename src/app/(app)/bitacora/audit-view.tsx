'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { Check, ChevronDown, ChevronRight, ChevronUp, DollarSign, Loader2, Mail, Pencil, User, X, type LucideIcon } from 'lucide-react';
import type { AuditIcon, AuditTone } from '@/domain/audit';
import { dayHeading } from '@/domain/time';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { BackLink } from './back-link';
import { ChangesTable } from './changes';
import type { AuditBatch, AuditItem } from './items';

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

/** The days of the page, newest first, each with its entries. */
function byDay(items: AuditItem[]): { day: string; dayText: string; items: AuditItem[] }[] {
  const days: { day: string; dayText: string; items: AuditItem[] }[] = [];
  for (const item of items) {
    const last = days[days.length - 1];
    if (last?.day === item.day) last.items.push(item);
    else days.push({ day: item.day, dayText: item.dayText, items: [item] });
  }
  return days;
}

/** Phone: the log by day; a row opens what changed. */
function AuditList({ items, today }: { items: AuditItem[]; today: string }) {
  return (
    <div className="flex flex-col gap-3 md:hidden">
      {byDay(items).map((day) => (
        <section key={day.day} aria-label={day.dayText} className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold tracking-[0.04em] text-muted-foreground">{dayHeading(day.day, today)}</h2>
          <Card asChild className="divide-y divide-secondary px-1">
            <ul>
              {day.items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/bitacora/${item.id}`}
                    className="flex min-h-16 items-center gap-3 rounded-xl p-2.5 outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/40"
                  >
                    <ToneIcon icon={item.icon} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[15px] leading-[1.35]">
                        <b className="font-semibold">{item.who}</b> {item.sentence}
                      </span>
                      {/* A change of name or password is told by its summary, whole (Design, "En la bitácora"). */}
                      {item.action === 'user.nameChanged' || item.action === 'user.passwordChanged' ? (
                        <span className="text-[13px] break-words text-muted-foreground">{item.summary}</span>
                      ) : (
                        <span className="truncate text-[13px] text-muted-foreground">{item.what}</span>
                      )}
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

/** Laptop: the log as a table; «Ver antes y después» opens what changed in the row itself. */
function AuditTable({ items }: { items: AuditItem[] }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <Card className="hidden overflow-x-auto md:block">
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
                  <Badge variant={BADGE[item.tone]} className="py-1">
                    {item.badge}
                  </Badge>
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
    </Card>
  );
}

export type AuditActions = (cursor: string) => Promise<AuditBatch>;

/** Bitácora of the Design: a list by day on a phone, a table on a laptop, and older days on request. */
export function AuditView({
  churchName,
  today,
  first,
  loadMore,
}: {
  churchName: string;
  /** YYYY-MM-DD in the church's time zone. */
  today: string;
  first: AuditBatch;
  loadMore: AuditActions;
}) {
  const [items, setItems] = useState(first.items);
  const [cursor, setCursor] = useState(first.nextCursor);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const more = () => {
    if (!cursor) return;
    setFailed(false);
    start(async () => {
      try {
        const next = await loadMore(cursor);
        setItems((current) => [...current, ...next.items]);
        setCursor(next.nextCursor);
      } catch {
        setFailed(true);
      }
    });
  };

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

      {items.length === 0 ? (
        <Card className="px-5 py-8 text-center text-[15px] text-muted-foreground">Todavía no hay nada en la bitácora.</Card>
      ) : (
        <>
          <AuditList items={items} today={today} />
          <AuditTable items={items} />
        </>
      )}

      {failed && (
        <p role="alert" className="text-center text-sm text-destructive">
          No pudimos cargar los días anteriores. Intente de nuevo.
        </p>
      )}
      {cursor && (
        <div className="flex justify-center">
          <Button type="button" variant="outline" size="lg" disabled={pending} onClick={more} className="w-full md:w-auto">
            {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
            Ver días anteriores
          </Button>
        </div>
      )}
    </>
  );
}
