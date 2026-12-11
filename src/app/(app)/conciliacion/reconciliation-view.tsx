'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { bookAmount } from '@/domain/ledger';
import type { Member } from '@/domain/members';
import { formatPesos } from '@/domain/money';
import { reconciliationName, skippedFortnightWarning } from '@/domain/reconciliation';
import { cn } from '@/lib/utils';
import type { Reconciliations } from '@/server/treasury';
import type { AccountOption, FundOption } from '../libro/entry-form';
import { RecordEntryProvider } from '../libro/record-entry';
import { NotLoaded } from '../load-state';
import { useReloadable } from '../use-reloadable';
import { CountSection } from './count-section';
import { DistributionSection } from './distribution-section';
import { OpeningParts } from './opening-parts';
import { OpeningSection } from './opening-section';
import { DifferenceBadge, RealMoneySection } from './real-money-section';
import { CloseReconciliationForm, OpenReconciliationForm } from './reconciliation-forms';
import { ReconciliationSteps } from './reconciliation-steps';
import { TitheSection } from './tithe-section';

type Option = { id: string; name: string };

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** 2026-12-06 → 6-dic-2026, as the Design writes dates in lists. */
function showDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day}-${SHORT_MONTHS[month - 1]}-${year}`;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The screen of the reconciliation. What it shows is its own state: after a
 * count it asks for it again with `load` instead of refreshing the route (as
 * the book does). Opening and closing do refresh it, and the state follows.
 * It also asks when it appears: see the effect below.
 */
export function ReconciliationView({
  initial,
  canWrite,
  funds,
  ministries,
  lineItems,
  members,
  accounts,
  today,
  load,
}: {
  initial: Reconciliations;
  canWrite: boolean;
  funds: FundOption[];
  ministries: Option[];
  lineItems: Option[];
  members: Member[];
  /** The accounts and their balances when the screen opened, for the expense of the distribution. */
  accounts: AccountOption[];
  today: string;
  load: () => Promise<Reconciliations>;
}) {
  const { data, status, reload, retry } = useReloadable(initial, load);
  // Coming back from another screen, Next may paint what this route rendered
  // the last time and not ask the server (a preload of the menu keeps it, as
  // the route has no loading state). Ask again, so no old figure stays.
  useEffect(reload, [reload]);
  const [unsaved, setUnsaved] = useState(false);
  // How the step Reparto saves at once what it has waiting, so closing does not leave it out.
  const saveDistribution = useRef<(() => Promise<boolean>) | null>(null);
  // After a failed reload no block of the open one shows its old figures.
  const current = status === 'ready';
  const reloading = { status, retry };
  const { open, closed, people, skipped, canLoadOpening, incomeDate, titheTotals } = data;
  // In the opening one the balances have their own block: the list is only of what else it takes.
  const listed = open?.openingSheet ? open.pending.filter((entry) => entry.type !== 'OPENING_BALANCE') : (open?.pending ?? []);
  // Only the treasurer opens meetings, so the warning is theirs (story 43). It never blocks.
  const warning = canWrite ? skippedFortnightWarning(skipped) : null;

  // The count has a column at the side on a wide screen; the rest keeps the width of the one at its left.
  const counting = Boolean(open && !open.openingSheet);
  const realMoney = open && (
    <RealMoneySection
      key={open.id}
      reconciliationId={open.id}
      differences={open.differences}
      canWrite={canWrite}
      reloading={reloading}
      onSaved={reload}
    />
  );
  const column = counting ? 'xl:max-w-[calc(100%-23.5rem)]' : '';

  const page = (
    <div>
      <main className={cn('mx-auto max-w-3xl px-4 py-8', counting && 'xl:max-w-6xl 2xl:max-w-7xl')}>
        <h1 className="text-2xl font-semibold tracking-tight">Conciliación</h1>
        <p className="mt-1 text-muted-foreground">
          La reunión con los pastores cierra la quincena: se lleva todos los movimientos pendientes, sin importar su fecha.
        </p>

        {warning && (
          <Alert variant="warning" className="mt-4">
            <p className="font-semibold">{warning}</p>
            <p>Lo que quedó pendiente entra en la próxima conciliación que cierre.</p>
          </Alert>
        )}

        {open ? (
          <section aria-labelledby="open-title" className="mt-6 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
            <div>
              <p id="open-title" className="text-sm font-medium text-primary">
                Conciliación abierta
              </p>
              <h2 className="text-lg font-semibold">{capitalize(reconciliationName(open))}</h2>
              <p className="text-sm text-muted-foreground">
                {open.opening && 'Primera conciliación · '}Reunión del {showDate(open.meetingDate)}
              </p>
            </div>

            {/* The opening balances have no distribution: their steps are the tabs of their parts. */}
            {open.distribution && <ReconciliationSteps />}

            {open.openingSheet ? (
              <OpeningParts
                key={`parts-${open.id}`}
                balances={
                  <OpeningSection
                    key={`opening-${open.id}`}
                    reconciliationId={open.id}
                    meetingDate={open.meetingDate}
                    sheet={open.openingSheet}
                    canWrite={canWrite}
                    reloading={reloading}
                    onSaved={reload}
                    onUnsaved={setUnsaved}
                  />
                }
                realMoney={realMoney}
              />
            ) : (
              <CountSection
                reconciliationId={open.id}
                count={open.count}
                titheTotals={titheTotals}
                countedCash={open.countedCash}
                summary={open.summary}
                accounts={open.accounts}
                realMoney={realMoney}
                members={members}
                canWrite={canWrite}
                reloading={reloading}
                onSaved={reload}
              />
            )}

            {open.distribution && (
              <DistributionSection
                key={`distribution-${open.id}`}
                reconciliationId={open.id}
                distribution={open.distribution}
                canWrite={canWrite}
                reloading={reloading}
                beforeClose={saveDistribution}
                onFundCreated={reload}
              />
            )}

            <div className={cn('space-y-4', column)}>
              {/* The opening balances are not tithes: the transfer shows only if the opening one also takes some. */}
              {(!open.opening || open.titheTransfer.tithes !== 0n || open.titheTransfer.adjusted) && (
                <TitheSection
                  key={`tithe-${open.id}`}
                  reconciliationId={open.id}
                  transfer={open.titheTransfer}
                  canWrite={canWrite}
                  reloading={reloading}
                  onSaved={reload}
                />
              )}

              {(!open.opening || listed.length > 0) && (
                <div className="border-t border-border pt-4">
                  <h3 className="text-base font-semibold">
                    {!current ? 'Movimientos pendientes' : listed.length === 1 ? '1 movimiento pendiente' : `${listed.length} movimientos pendientes`}
                  </h3>
                  <NotLoaded reloading={reloading} what="los movimientos pendientes" />
                  {!current ? null : listed.length === 0 ? (
                    <p className="mt-1 text-sm text-muted-foreground">No hay movimientos pendientes. La conciliación se puede cerrar igual.</p>
                  ) : (
                    <div className="mt-2 overflow-x-auto rounded-lg border border-border">
                      <table className="w-full text-sm">
                        <thead className="bg-muted text-left text-xs text-muted-foreground">
                          <tr>
                            <th scope="col" className="px-2 py-2 sm:px-3">Fecha</th>
                            <th scope="col" className="px-2 py-2 sm:px-3">Concepto</th>
                            <th scope="col" className="px-2 py-2 text-right sm:px-3">Monto</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-secondary">
                          {listed.map((entry) => {
                            // Money going out: an expense, or the reversal of an income.
                            const out = bookAmount(entry) < 0n;
                            return (
                              <tr key={entry.id} className="align-top">
                                <td className="px-2 py-2 whitespace-nowrap tabular-nums sm:px-3">{showDate(entry.date)}</td>
                                <td className="px-2 py-2 break-words sm:px-3">{entry.concept}</td>
                                <td className={`px-2 py-2 text-right whitespace-nowrap tabular-nums sm:px-3 ${out ? 'text-destructive' : ''}`}>
                                  {out ? '-' : ''}
                                  {formatPesos(entry.amount)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Closing cannot be undone: not with the figures of before. The form stays, with who was marked. */}
              {canWrite && <NotLoaded reloading={reloading} what="las cifras del cierre" />}
              {canWrite ? (
                <div id="cerrar" hidden={!current} className="scroll-mt-4">
                  <CloseReconciliationForm
                    reconciliationId={open.id}
                    people={people}
                    pendingCount={open.pending.length}
                    differences={open.differences}
                    titheTransfer={open.titheTransfer.amount}
                    opening={open.openingSheet ? { loaded: open.openingSheet.totals.total > 0n, unsaved } : undefined}
                    beforeClose={() => saveDistribution.current?.() ?? Promise.resolve(true)}
                  />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">El tesorero la cierra al terminar la reunión.</p>
              )}
            </div>
          </section>
        ) : (
          <section aria-labelledby="no-open-title" className="mt-6 space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
            <h2 id="no-open-title" className="text-lg font-semibold">
              Sin conciliación en curso
            </h2>
            {canWrite && canLoadOpening && (
              <div className="space-y-3 border-b border-border pb-4">
                <p className="text-sm text-muted-foreground">
                  ¿Va a empezar a usar Alfolí? Cargue primero los saldos que dejó la última reunión en papel: quedan cerrados como la
                  primera conciliación. Si cierra otra antes, ya no podrá cargarlos.
                </p>
                <OpenReconciliationForm kind="opening" />
              </div>
            )}
            {canWrite ? (
              <>
                <p className="text-sm text-muted-foreground">Ábrala el día de la reunión con los pastores; la app le pone el nombre de la quincena.</p>
                <OpenReconciliationForm secondary={canLoadOpening} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">El tesorero la abre el día de la reunión.</p>
            )}
          </section>
        )}

        <section aria-labelledby="closed-title" className={cn('mt-8', column)}>
          <h2 id="closed-title" className="text-lg font-semibold">
            Conciliaciones cerradas
          </h2>
          {closed.length === 0 ? (
            <p className="mt-2 text-muted-foreground">Todavía no hay conciliaciones cerradas.</p>
          ) : (
            <ul className="mt-2 divide-y divide-secondary rounded-xl border border-border bg-card">
              {closed.map((reconciliation) => (
                <li key={reconciliation.id} className="space-y-1 p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <h3 className="font-semibold">{capitalize(reconciliationName(reconciliation))}</h3>
                    <Badge variant="reconciled">Cerrada</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {reconciliation.opening && 'Primera conciliación · '}Reunión del {showDate(reconciliation.meetingDate)} ·{' '}
                    {reconciliation.entryCount === 1 ? '1 movimiento' : `${reconciliation.entryCount} movimientos`}
                  </p>
                  <p className="text-sm break-words">
                    <span className="font-medium">Presentes:</span> {reconciliation.attendees.map((person) => person.name).join(', ')}
                  </p>
                  {reconciliation.titheTransfer !== null && !(reconciliation.opening && reconciliation.titheTransfer === 0n) && (
                    <p className="text-sm tabular-nums">
                      <span className="font-medium">Traslado al Diezmo de diezmos:</span> {formatPesos(reconciliation.titheTransfer)}
                    </p>
                  )}
                  <dl className="space-y-1 pt-1 text-sm">
                    {reconciliation.differences.map((line) => (
                      <div key={line.accountId}>
                        <div className="flex items-center justify-between gap-3">
                          <dt className="min-w-0 break-words">
                            {line.name}
                            {line.real !== null && (
                              <span className="ml-2 text-muted-foreground tabular-nums">{formatPesos(line.real)}</span>
                            )}
                          </dt>
                          <dd>
                            <DifferenceBadge difference={line.difference} />
                          </dd>
                        </div>
                        {line.note && <dd className="break-words text-muted-foreground">{line.note}</dd>}
                      </div>
                    ))}
                  </dl>
                  <div className="pt-2">
                    <Button asChild variant="outline" className="w-full sm:w-auto">
                      <Link href={`/conciliacion/${reconciliation.id}`}>
                        Ver acta
                        <span className="sr-only">
                          {' '}
                          {reconciliation.opening ? 'de los' : 'de la'} {reconciliationName(reconciliation)}
                        </span>
                        <ChevronRight aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );

  // The provider holds the panel of the distribution's expense.
  if (!canWrite) return page;
  return (
    <RecordEntryProvider funds={funds} accounts={accounts} ministries={ministries} lineItems={lineItems} members={members} today={today} incomeDate={incomeDate} titheTotals={titheTotals} reloading={reloading} onSaved={reload}>
      {page}
    </RecordEntryProvider>
  );
}
