'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { activeRange, dateRangeQuery, readDateRange, type DateRange } from '@/domain/date-filters';
import { queryOf } from '@/domain/query-filters';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { FilterBar, ListSection, NoResults } from '../filter-bar';
import { NotLoaded } from '../load-state';
import { countOf, LoadMore, type Noun } from '../load-more';
import { usePages, type PagesRequest } from '../use-pages';
import type { ClosedBook, ClosedItem } from './closed-items';

const RECONCILIATIONS: Noun = ['conciliación', 'conciliaciones'];
const MOVEMENTS: Noun = ['movimiento', 'movimientos'];
const TITLE = 'Conciliaciones cerradas';

const minutesPath = (id: string) => `/conciliacion/${id}`;

const howClass = ({ how }: ClosedItem) => cn('break-words', how.warns ? 'text-warning' : 'text-muted-foreground');

function ClosedCards({ items, busy }: { items: ClosedItem[]; busy: boolean }) {
  return (
    <Card asChild className={cn('divide-y divide-border px-1 md:hidden', busy && 'opacity-60')}>
      <ul aria-busy={busy}>
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={minutesPath(item.id)}
              className="flex items-start gap-3 rounded-xl p-2.5 outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/40"
            >
              <span className="flex size-9 flex-none items-center justify-center rounded-[10px] bg-accent text-accent-foreground">
                <Check aria-hidden="true" className="size-[18px]" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <b className="min-w-0 text-[15px] font-semibold [overflow-wrap:anywhere]">
                    <span className="sr-only">Ver acta:</span> {item.name}
                  </b>
                  <Badge variant="reconciled">Cerrada</Badge>
                </span>
                <span className="text-[13px] text-muted-foreground">
                  Reunión del {item.meeting} · {countOf(item.movements, MOVEMENTS)}
                </span>
                <span className={cn('text-[13px]', howClass(item))}>{item.how.text}</span>
              </span>
              <ChevronRight aria-hidden="true" className="size-4 flex-none self-center text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ClosedTable({ items, busy }: { items: ClosedItem[]; busy: boolean }) {
  return (
    <div aria-busy={busy} className={cn('hidden overflow-x-auto md:block', busy && 'opacity-60')}>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs font-semibold text-muted-foreground">
            {['Título', 'Reunión', 'Movimientos', 'Cómo cerró', 'Estado'].map((heading) => (
              <th key={heading} scope="col" className={cn('px-3 py-2.5 font-semibold', heading === 'Movimientos' && 'text-right')}>
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((item) => (
            <tr key={item.id} className="align-top">
              <td className="min-w-48 px-3 py-3 [overflow-wrap:anywhere]">
                <Link href={minutesPath(item.id)} className="inline-block font-semibold text-primary underline-offset-2 hover:underline">
                  <span className="sr-only">Ver acta:</span> {item.name}
                </Link>
              </td>
              <td className="px-3 py-3 whitespace-nowrap tabular-nums">{item.meeting}</td>
              <td className="px-3 py-3 text-right tabular-nums">{item.movements}</td>
              <td className={cn('px-3 py-3', howClass(item))}>{item.how.text}</td>
              <td className="px-3 py-3">
                <Badge variant="reconciled">Cerrada</Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ClosedList({
  today,
  initial,
  load,
}: {
  today: string;
  initial: ClosedBook;
  load: (request: PagesRequest) => Promise<ClosedBook>;
}) {
  const params = useSearchParams();
  const pathname = usePathname();
  const asked = readDateRange(params);
  const { data: book, filtering: waiting, status, reload, retry, more, moreStatus } = usePages(initial, load, queryOf(dateRangeQuery(asked)));
  const refresh = useRef(reload);
  useEffect(() => refresh.current(), []);
  const range = activeRange(book.filters);
  const filtered = Boolean(range.from || range.to);
  const { rows, total } = book.page;
  const setRange = (next: DateRange) => {
    const query = queryOf(dateRangeQuery(next));
    window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname);
  };
  const clear = () => setRange({});
  const heading = (
    <h2 id="closed-title" className="font-sans text-lg font-semibold md:px-4 md:pt-4">
      {TITLE}
    </h2>
  );

  if (status !== 'ready') {
    return (
      <ListSection titleId="closed-title">
        {heading}
        <div className="md:px-4 md:pb-4">
          <NotLoaded reloading={{ status, retry }} what="las conciliaciones cerradas" />
        </div>
      </ListSection>
    );
  }
  if (total === 0 && !filtered && !waiting) {
    return (
      <ListSection titleId="closed-title">
        {heading}
        <p className="text-muted-foreground md:px-4 md:pb-4">Todavía no hay conciliaciones cerradas.</p>
      </ListSection>
    );
  }
  return (
    <ListSection titleId="closed-title">
      <FilterBar
        title={TITLE}
        titleId="closed-title"
        groupLabel="Filtros de las conciliaciones"
        sheetTitle="Filtrar conciliaciones"
        filters={[{ key: 'dates', label: 'Fechas', type: 'dates', range: asked, today, onChange: setRange }]}
        shown={rows.length}
        total={total}
        noun={RECONCILIATIONS}
        waiting={waiting}
        onClear={clear}
      />
      {total === 0 && !waiting ? (
        <NoResults title="Ninguna conciliación cerrada coincide con las fechas." onClear={clear} />
      ) : (
        <>
          <ClosedCards items={rows} busy={waiting} />
          <ClosedTable items={rows} busy={waiting} />
        </>
      )}
      {!waiting && (
        <LoadMore
          shown={rows.length}
          total={total}
          noun={RECONCILIATIONS}
          filtered={filtered}
          status={moreStatus}
          onMore={more}
          className="md:border-t md:border-border md:px-4 md:py-4"
        />
      )}
    </ListSection>
  );
}
