import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { fortnightName } from '@/domain/reconciliation';
import { formatPesos } from '@/domain/money';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getReconciliations } from '@/server/treasury';
import { AppHeader } from '../app-header';
import { CloseReconciliationForm, OpenReconciliationForm } from './reconciliation-forms';

export const metadata: Metadata = { title: 'Conciliación · Alfolí' };

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** 2026-12-06 → 6-dic-2026, as the Design writes dates in lists. */
function showDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day}-${SHORT_MONTHS[month - 1]}-${year}`;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The reconciliation (Conciliación) with the pastors (ADR 0002): open it on
 * the day of the meeting, mark who was present and close it. Below, the
 * closed ones, the most recent first, with their minimal minutes. Pastors read.
 */
export default async function ReconciliationPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const canWrite = current.church.role === 'TREASURER';
  const { open, closed, people } = await getReconciliations(getDb(), current.user.id);

  return (
    <div className="min-h-dvh">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Conciliación</h1>
        <p className="mt-1 text-muted-foreground">
          La reunión con los pastores cierra la quincena: se lleva todos los movimientos pendientes, sin importar su fecha.
        </p>

        {open ? (
          <section aria-labelledby="open-title" className="mt-6 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
            <div>
              <p id="open-title" className="text-sm font-medium text-primary">
                Conciliación abierta
              </p>
              <h2 className="text-lg font-semibold">{capitalize(fortnightName(open.fortnight))}</h2>
              <p className="text-sm text-muted-foreground">Reunión del {showDate(open.meetingDate)}</p>
            </div>

            <div>
              <h3 className="text-base font-semibold">
                {open.pending.length === 1 ? '1 movimiento pendiente' : `${open.pending.length} movimientos pendientes`}
              </h3>
              {open.pending.length === 0 ? (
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
                      {open.pending.map((entry) => (
                        <tr key={entry.id} className="align-top">
                          <td className="px-2 py-2 whitespace-nowrap tabular-nums sm:px-3">{showDate(entry.date)}</td>
                          <td className="px-2 py-2 break-words sm:px-3">{entry.concept}</td>
                          <td
                            className={`px-2 py-2 text-right whitespace-nowrap tabular-nums sm:px-3 ${entry.type === 'EXPENSE' ? 'text-destructive' : ''}`}
                          >
                            {entry.type === 'EXPENSE' ? '-' : ''}
                            {formatPesos(entry.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {canWrite ? (
              <CloseReconciliationForm reconciliationId={open.id} people={people} pendingCount={open.pending.length} />
            ) : (
              <p className="text-sm text-muted-foreground">El tesorero la cierra al terminar la reunión.</p>
            )}
          </section>
        ) : (
          <section aria-labelledby="no-open-title" className="mt-6 space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
            <h2 id="no-open-title" className="text-lg font-semibold">
              Sin conciliación en curso
            </h2>
            {canWrite ? (
              <>
                <p className="text-sm text-muted-foreground">Ábrala el día de la reunión con los pastores; la app le pone el nombre de la quincena.</p>
                <OpenReconciliationForm />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">El tesorero la abre el día de la reunión.</p>
            )}
          </section>
        )}

        <section aria-labelledby="closed-title" className="mt-8">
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
                    <h3 className="font-semibold">{capitalize(fortnightName(reconciliation.fortnight))}</h3>
                    <Badge variant="reconciled">Cerrada</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Reunión del {showDate(reconciliation.meetingDate)} ·{' '}
                    {reconciliation.entryCount === 1 ? '1 movimiento' : `${reconciliation.entryCount} movimientos`}
                  </p>
                  <p className="text-sm break-words">
                    <span className="font-medium">Presentes:</span> {reconciliation.attendees.map((person) => person.name).join(', ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
