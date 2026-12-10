import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { countedCashMessage } from '@/domain/count';
import { formatPesos } from '@/domain/money';
import { reconciliationName } from '@/domain/reconciliation';
import { dayLabel } from '@/domain/time';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getMinutes } from '@/server/treasury';
import { BackLink } from '../../bitacora/back-link';
import { MinutesBlocks, MinutesSummary } from './minutes-sheet';
import { RealMoneyTable } from './real-money-table';

export const metadata: Metadata = { title: 'Acta' };

const ROLE_LABEL = { TREASURER: 'Tesorero', PASTOR: 'Pastor' } as const;

const count = (n: number) => (n === 1 ? '1 movimiento' : `${n} movimientos`);

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt>{label}</dt>
      <dd className="text-right font-bold tabular-nums">{children}</dd>
    </div>
  );
}

/**
 * The minutes (Acta) of one closed reconciliation, read as the sheet of the
 * meeting (spec 175, ticket 176): the summary of the fortnight next to the
 * attendees, the entries by blocks, then the real money and the counted cash.
 * Treasurer and pastors read the same screen: nothing here writes.
 */
export default async function MinutesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const minutes = await getMinutes(getDb(), current.user.id, id);
  if (!minutes) notFound();
  const { sheet, countedCash } = minutes;

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pt-2 pb-8 md:pt-7">
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          <BackLink href="/conciliacion" label="Volver a las actas" />
          <h1 className="text-[22px] leading-7 font-semibold md:text-[28px] md:leading-[34px]">
            Acta · {reconciliationName(minutes)}
          </h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Reunión del {dayLabel(minutes.meetingDate)} · {count(minutes.entryCount)}
        </p>
        <div>
          <Badge variant="reconciled">Cerrada</Badge>
        </div>
      </header>

      <div className={cn('grid items-start gap-4', !minutes.opening && 'md:grid-cols-2')}>
        {/* The opening one has no fortnight: only its opening balances. */}
        {!minutes.opening && <MinutesSummary summary={sheet.summary} />}
        <Card asChild className="flex flex-col gap-2 p-4">
          <section aria-labelledby="attendees-title">
            <h2 id="attendees-title" className="font-serif text-xl font-semibold">
              Presentes
            </h2>
            <ul className="flex flex-col">
              {minutes.attendees.map((person) => (
                <li key={person.userId} className="flex justify-between gap-3 border-t border-border py-2 text-[15px]">
                  <span className="min-w-0 font-semibold break-words">{person.name}</span>
                  <span className="text-muted-foreground">{ROLE_LABEL[person.role]}</span>
                </li>
              ))}
            </ul>
          </section>
        </Card>
      </div>

      {sheet.blocks.length === 0 ? (
        <p className="text-sm text-muted-foreground">Esta conciliación no se llevó movimientos.</p>
      ) : (
        <MinutesBlocks sheet={sheet} />
      )}

      <Section id="money-title" title="Plata real y diferencias">
        <RealMoneyTable differences={minutes.differences} />
      </Section>

      {countedCash && (
        <Section id="counted-title" title="Efectivo contado">
          <Card className="px-3.5 py-3 text-sm">
            <dl className="space-y-1">
              <Line label="Billetes contados">{formatPesos(countedCash.counted!)}</Line>
              <Line label="Registrado en efectivo">{formatPesos(countedCash.registered)}</Line>
              <Line label="Diferencia">
                <Badge variant={countedCash.status === 'SQUARE' ? 'reconciled' : 'pending'} className="tabular-nums">
                  {countedCashMessage(countedCash).title}
                </Badge>
              </Line>
            </dl>
          </Card>
        </Section>
      )}
    </main>
  );
}
