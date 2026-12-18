'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ChevronLeft, Pencil, Receipt } from 'lucide-react';
import type { HistoryKind, HistoryLine } from '@/domain/member-history';
import { MEMBER_TYPE_LABELS } from '@/domain/members';
import { formatPesos } from '@/domain/money';
import { fortnightName } from '@/domain/reconciliation';
import { dayLabel } from '@/domain/time';
import type { MemberHistoryPage } from '@/server/treasury';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import type { PagesRequest } from '../../use-pages';
import { Avatar, ConfirmDeactivate, MemberSheet, type MemberFormActions } from '../member-form';

export type MemberHistoryActions = MemberFormActions & {
  page: (memberId: string, request: PagesRequest) => Promise<MemberHistoryPage>;
};

export type MemberHistoryProps = {
  history: MemberHistoryPage;
  backQuery: string;
  canWrite: boolean;
  actions: MemberHistoryActions;
};

const KIND_LABELS: Record<HistoryKind, string> = { TITHE: 'Diezmo', OFFERING: 'Ofrenda' };

const minutesPath = (reconciliationId: string) => `/conciliacion/${reconciliationId}`;

const capitalized = (text: string) => text.charAt(0).toLocaleUpperCase('es') + text.slice(1);

const linkClass = 'font-semibold text-primary underline-offset-2 hover:underline';

function FortnightLink({ id, fortnights, lower }: { id: string; fortnights: Record<string, string>; lower?: boolean }) {
  const fortnight = fortnights[id];
  if (!fortnight) return <span>—</span>;
  const name = fortnightName(fortnight);
  return (
    <Link href={minutesPath(id)} className={linkClass}>
      {lower ? name : capitalized(name)}
    </Link>
  );
}

function Taken({ line, fortnights }: { line: HistoryLine; fortnights: Record<string, string> }) {
  return line.reconciliationId ? (
    <FortnightLink id={line.reconciliationId} fortnights={fortnights} />
  ) : (
    <span className="text-muted-foreground">Pendiente</span>
  );
}

function ReversalNote({ line, fortnights }: { line: HistoryLine; fortnights: Record<string, string> }) {
  if (!line.reversal) return null;
  const { reconciliationId } = line.reversal;
  return reconciliationId ? (
    <p className="text-[13px] text-muted-foreground">
      Anulado en la <FortnightLink id={reconciliationId} fortnights={fortnights} lower />
    </p>
  ) : (
    <p className="text-[13px] text-muted-foreground">Anulado · pendiente de conciliar</p>
  );
}

const kindBadge = (kind: HistoryKind) => <Badge variant={kind === 'TITHE' ? 'reconciled' : 'info'}>{KIND_LABELS[kind]}</Badge>;

const amountClass = (line: HistoryLine) =>
  cn('font-semibold whitespace-nowrap tabular-nums', line.reversal && 'text-muted-foreground line-through');

function LineCards({ history }: { history: MemberHistoryPage }) {
  const { accounts, fortnights } = history;
  const lines = history.page.rows;
  return (
    <Card asChild className="overflow-hidden md:hidden">
      <ul aria-label="Diezmos y ofrendas" className="divide-y divide-border">
        {lines.map((line) => (
          <li key={line.id} className={cn('flex flex-col gap-1.5 p-3.5', line.reversal && 'bg-secondary')}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="font-medium whitespace-nowrap">{dayLabel(line.date)}</span>
                {kindBadge(line.kind)}
                {line.reversal && <Badge variant="negative">Anulado</Badge>}
              </div>
              <span className={amountClass(line)}>{formatPesos(line.amount)}</span>
            </div>
            <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
              <span>{accounts[line.accountId] ?? '—'}</span>
              <span aria-hidden="true">·</span>
              <Taken line={line} fortnights={fortnights} />
            </p>
            {line.concept && <p className="text-sm [overflow-wrap:anywhere]">{line.concept}</p>}
            <ReversalNote line={line} fortnights={fortnights} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

const th = 'border-b border-border px-4 py-2.5 text-left text-xs font-semibold tracking-[.04em] whitespace-nowrap text-muted-foreground uppercase';
const td = 'border-b border-border px-4 py-3 text-sm align-top';

function LineTable({ history }: { history: MemberHistoryPage }) {
  const { accounts, fortnights } = history;
  const lines = history.page.rows;
  return (
    <Card className="hidden overflow-x-auto md:block">
      <table className="w-full border-collapse [&_tbody_tr:last-child_td]:border-b-0">
        <thead>
          <tr>
            <th className={th}>Fecha</th>
            <th className={th}>Clase</th>
            <th className={th}>Cuenta</th>
            <th className={th}>Quincena</th>
            <th className={cn(th, 'text-right')}>Monto</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id} className={cn(line.reversal && 'bg-secondary')}>
              <td className={cn(td, 'whitespace-nowrap tabular-nums')}>{dayLabel(line.date)}</td>
              <td className={td}>
                <div className="flex flex-col items-start gap-1">
                  <span className="flex items-center gap-2">
                    {kindBadge(line.kind)}
                    {line.reversal && <Badge variant="negative">Anulado</Badge>}
                  </span>
                  {line.concept && <span className="[overflow-wrap:anywhere]">{line.concept}</span>}
                </div>
              </td>
              <td className={td}>{accounts[line.accountId] ?? '—'}</td>
              <td className={td}>
                <div className="flex flex-col gap-0.5">
                  <Taken line={line} fortnights={fortnights} />
                  <ReversalNote line={line} fortnights={fortnights} />
                </div>
              </td>
              <td className={cn(td, 'text-right')}>
                <span className={amountClass(line)}>{formatPesos(line.amount)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function Totals({ totals }: { totals: MemberHistoryPage['totals'] }) {
  const figures = [
    ['Diezmos', totals.tithes],
    ['Ofrendas', totals.offerings],
    ['Total', totals.total],
  ] as const;
  return (
    <Card asChild className="p-4">
      <dl role="group" aria-label="Totales" className="grid grid-cols-3 gap-3 md:max-w-xl md:self-end">
        {figures.map(([label, amount]) => (
          <div key={label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs font-semibold tracking-[.04em] text-muted-foreground uppercase">{label}</dt>
            <dd className={cn('tabular-nums', label === 'Total' ? 'text-lg font-bold' : 'text-base font-semibold')}>{formatPesos(amount)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function Nothing({ name }: { name: string }) {
  return (
    <Card className="mx-auto flex w-full max-w-md flex-col items-center gap-3 border-dashed px-5 py-8 text-center">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
        <Receipt aria-hidden="true" className="size-7" />
      </div>
      <h2 className="text-[22px] font-semibold">Todavía no hay nada</h2>
      <p className="text-[15px] leading-normal text-muted-foreground">Todavía no hay diezmos ni ofrendas con el nombre de {name}.</p>
    </Card>
  );
}

export function MemberHistoryView({ history, backQuery, canWrite, actions }: MemberHistoryProps) {
  const { member, totals } = history;
  const lines = history.page.rows;
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const done = (message: string) => {
    setEditing(false);
    setConfirming(false);
    setToast(message);
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <Link
          href={backQuery ? `/miembros?${backQuery}` : '/miembros'}
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-[15px] font-semibold text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
          Volver a Miembros
        </Link>
        {canWrite && (
          <Button type="button" variant="outline" onClick={() => setEditing(true)}>
            <Pencil aria-hidden="true" />
            Editar
          </Button>
        )}
      </div>

      <header className="flex items-center gap-3 md:gap-4">
        <Avatar name={member.name} active={member.active} className="size-12 text-base md:size-14 md:text-lg" />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-[28px] leading-[34px] font-semibold break-words md:text-[32px] md:leading-10">{member.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{MEMBER_TYPE_LABELS[member.type]}</span>
            <Badge variant={member.active ? 'reconciled' : 'restricted'}>{member.active ? 'Activo' : 'Desactivado'}</Badge>
          </div>
        </div>
      </header>

      {!member.active && (
        <Alert variant="info">
          Este miembro está desactivado: ya no aparece al registrar un diezmo nuevo. Su historial se conserva.
        </Alert>
      )}

      {lines.length === 0 ? (
        <Nothing name={member.name} />
      ) : (
        <>
          <LineCards history={history} />
          <LineTable history={history} />
          <Totals totals={totals} />
        </>
      )}

      {editing && !confirming && (
        <MemberSheet
          target={{ member }}
          actions={actions}
          onClose={() => setEditing(false)}
          onSaved={(message) => done(message)}
          onDeactivate={() => setConfirming(true)}
        />
      )}
      {confirming && (
        <ConfirmDeactivate
          member={member}
          action={actions.change}
          onCancel={() => setConfirming(false)}
          onDone={() => done('Miembro desactivado. Su historial se conserva.')}
        />
      )}
      {toast && (
        <Toast onClose={() => setToast(null)} className="bottom-[calc(6rem+env(safe-area-inset-bottom))] md:bottom-6">
          {toast}
        </Toast>
      )}
    </>
  );
}
