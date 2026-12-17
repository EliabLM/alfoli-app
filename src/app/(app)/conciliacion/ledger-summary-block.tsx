'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { ChevronRight, ExternalLink, Pencil } from 'lucide-react';
import { ANONYMOUS_TITHE, entryTitle, type LedgerRow } from '@/domain/ledger';
import { filtersToQuery } from '@/domain/ledger-filters';
import type { LedgerSummary, SummaryGroup, SummaryTotal } from '@/domain/ledger-summary';
import { formatPesos } from '@/domain/money';
import { withQuery } from '@/domain/query-filters';
import { dayLabel } from '@/domain/time';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { accountText } from '../libro/entries';
import { NotLoaded } from '../load-state';
import type { Reloading } from '../use-reloadable';
import { Block } from './block';

const PENDING_IN_THE_BOOK = withQuery('/libro', filtersToQuery({ status: 'PENDING' }));

const HINT = 'Los movimientos pendientes, que son los que se lleva esta conciliación. Toque una fila para verlos uno por uno.';

const MISSING_ONE = 'Si falta alguno, regístrelo en el Libro y aquí aparece al volver.';

const TRANSFERS_ADD_NOTHING = 'Un traslado no cambia el total: la plata solo pasa de un lugar a otro.';

function lineName(line: LedgerRow): string {
  if (line.reversal || line.incomeClass === 'OFFERING') return entryTitle(line);
  return line.memberName ?? (line.anonymous ? ANONYMOUS_TITHE : line.concept);
}

function Lines({ id, label, lines, canWrite }: { id: string; label: string; lines: LedgerRow[]; canWrite: boolean }) {
  return (
    <div className="border-t border-border bg-muted/40 px-3 py-1 sm:pl-10">
      <ul id={id} aria-label={label} className="divide-y divide-border">
        {lines.map((line) => (
          <li key={line.id} className="flex min-h-11 items-center gap-3 py-1.5">
            <span className="min-w-0 flex-1">
              <span className={cn('block text-[15px] break-words', line.anonymous && !line.reversal && 'italic')}>{lineName(line)}</span>
              <span className="block text-[13px] break-words text-muted-foreground">{`${dayLabel(line.date)} · ${accountText(line)}`}</span>
            </span>
            <span className={cn('whitespace-nowrap tabular-nums', line.net === 0n ? 'text-muted-foreground' : 'font-bold')}>
              {formatPesos(line.net === 0n ? line.amount : line.net)}
            </span>
            {canWrite && (
              <Button asChild variant="ghost" size="icon">
                <Link href={`/libro/${line.id}/editar?volver=conciliacion`} aria-label={`Abrir en el libro: ${lineName(line)}`}>
                  <Pencil aria-hidden="true" />
                </Link>
              </Button>
            )}
          </li>
        ))}
      </ul>
      {lines.some((line) => line.net === 0n) && <p className="border-t border-border py-2 text-[13px] text-muted-foreground">{TRANSFERS_ADD_NOTHING}</p>}
    </div>
  );
}

function Figures({ label, group, strong }: { label: string; group: SummaryTotal; strong?: boolean }) {
  return (
    <>
      <span className="min-w-0 flex-1 text-left">
        <span className={cn('block text-[15px] break-words', strong ? 'font-bold' : 'font-medium')}>{label}</span>
        <span className="block text-[13px] font-normal text-muted-foreground">{`${group.count} ${group.count === 1 ? 'movimiento' : 'movimientos'}`}</span>
      </span>
      <span className={cn('font-serif font-bold whitespace-nowrap tabular-nums', strong ? 'text-xl' : 'text-lg')}>{formatPesos(group.total)}</span>
    </>
  );
}

const ROW = 'flex min-h-14 w-full items-center gap-2 px-3 py-2';

const CHEVRON = 'size-[18px] flex-none text-muted-foreground';

function GroupRow({ label, group, canWrite }: { label: string; group: SummaryGroup; canWrite: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  if (group.count === 0) {
    return (
      <li className={ROW}>
        <span className={CHEVRON} />
        <Figures label={label} group={group} />
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className={cn(ROW, 'cursor-pointer rounded-lg outline-none hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:ring-inset')}
      >
        <ChevronRight aria-hidden="true" className={cn(CHEVRON, open && 'rotate-90')} />
        <Figures label={label} group={group} />
      </button>
      {open && <Lines id={id} label={label} lines={group.lines} canWrite={canWrite} />}
    </li>
  );
}

function TotalRow({ label, total }: { label: string; total: SummaryTotal }) {
  return (
    <li className={cn(ROW, 'bg-muted')}>
      <span className={CHEVRON} />
      <Figures label={label} group={total} strong />
    </li>
  );
}

export function LedgerSummaryBlock({ summary, canWrite, reloading }: { summary: LedgerSummary; canWrite: boolean; reloading: Reloading }) {
  const row = (label: string, group: SummaryGroup) => <GroupRow label={label} group={group} canWrite={canWrite} />;
  return (
    <Block title="Lo que trae el libro" hint={canWrite ? `${HINT} ${MISSING_ONE}` : HINT} anchor="libro">
      <NotLoaded reloading={reloading} what="lo que trae el libro" />
      {reloading.status === 'ready' && (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
          {row('Diezmos en efectivo', summary.cashTithes)}
          {row('Diezmos en transferencia', summary.digitalTithes)}
          <TotalRow label="Diezmo total" total={summary.tithes} />
          {row('Ofrendas en efectivo', summary.cashOfferings)}
          {row('Ofrendas en transferencia', summary.digitalOfferings)}
          <TotalRow label="Ofrenda total" total={summary.offerings} />
          {row('Gastos', summary.expenses)}
          {summary.others.count > 0 && row('Otros', summary.others)}
        </ul>
      )}
      <Button asChild variant="outline">
        <a href={PENDING_IN_THE_BOOK} target="_blank" rel="noopener">
          Ver en el libro <span className="sr-only">(abre otra pestaña)</span>
          <ExternalLink aria-hidden="true" />
        </a>
      </Button>
    </Block>
  );
}
