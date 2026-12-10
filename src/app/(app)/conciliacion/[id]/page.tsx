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
import { entryTitle } from '@/domain/ledger';
import { entryDetail, signedAmount } from '../../libro/entries';
import { CHANNEL_LABEL } from '../channel-label';
import { DifferenceBadge } from '../real-money-section';
import { Totals } from './totals';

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
 * The minutes (Acta) of one closed reconciliation (spec #1, stories 55 and
 * 56). Treasurer and pastors read the same screen: nothing here writes. The
 * approved Design has no board for it, so it uses its cards and badges.
 */
export default async function MinutesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const minutes = await getMinutes(getDb(), current.user.id, id);
  if (!minutes) notFound();
  const { totals, tithe, movements, countedCash } = minutes;
  const earlier = movements.filter((row) => row.earlier).length;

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

      <Section id="attendees-title" title="Presentes">
        <Card asChild className="divide-y divide-secondary px-3.5">
          <ul>
            {minutes.attendees.map((person) => (
              <li key={person.userId} className="flex justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0 break-words">{person.name}</span>
                <span className="text-muted-foreground">{ROLE_LABEL[person.role]}</span>
              </li>
            ))}
          </ul>
        </Card>
      </Section>

      <Section id="funds-title" title="Totales por fondo">
        <Totals lines={[...totals.byFund, { id: 'total', name: 'Total', ...totals.total, transfers: null }]} />
      </Section>

      <Section id="channels-title" title="Totales por medio">
        <Totals lines={totals.byChannel.map((line) => ({ ...line, name: CHANNEL_LABEL[line.id] }))} />
      </Section>

      <Section id="money-title" title="Plata real y diferencias">
        <Card className="divide-y divide-secondary px-3.5">
          {minutes.differences.map((line) => (
            <div key={line.channel} className="space-y-1 py-3 text-sm">
              <h3 className="font-semibold">{CHANNEL_LABEL[line.channel]}</h3>
              <dl className="space-y-1">
                <Line label="Según el libro">{formatPesos(line.expected)}</Line>
                <Line label="Plata real">{line.real === null ? 'Sin anotar' : formatPesos(line.real)}</Line>
                <Line label="Diferencia">
                  <DifferenceBadge difference={line.difference} />
                </Line>
              </dl>
              {line.note && <p className="break-words text-muted-foreground">Nota: {line.note}</p>}
            </div>
          ))}
        </Card>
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

      {/* The opening one only has this when it also took tithes. */}
      {(!minutes.opening || tithe.tithes !== 0n || Boolean(tithe.transferred)) && (
        <Section id="tithe-title" title="Diezmo de diezmos">
          <Card className="px-3.5 py-3 text-sm">
            <dl className="space-y-1">
              <Line label="Diezmos de la conciliación">{formatPesos(tithe.tithes)}</Line>
              <Line label="10 % propuesto">{formatPesos(tithe.proposal)}</Line>
              <Line label="Trasladado">{tithe.transferred === null ? 'No se registró' : formatPesos(tithe.transferred)}</Line>
            </dl>
          </Card>
        </Section>
      )}

      <Section id="movements-title" title="Movimientos">
        {earlier > 0 && (
          <p className="text-sm text-muted-foreground">
            {earlier === 1 ? '1 tiene' : `${earlier} tienen`} fecha anterior a la quincena: {earlier === 1 ? 'entró' : 'entraron'} tarde.
          </p>
        )}
        {movements.length === 0 ? (
          <p className="text-sm text-muted-foreground">Esta conciliación no se llevó movimientos.</p>
        ) : (
          <Card asChild className="divide-y divide-secondary px-3.5">
            <ul>
              {movements.map((row) => (
                <li key={row.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                  <div className="flex min-w-0 flex-col items-start gap-0.5">
                    <span className="font-semibold break-words">{entryTitle(row)}</span>
                    <span className="break-words text-muted-foreground">
                      {dayLabel(row.date)} · {entryDetail(row)}
                    </span>
                    {row.reversal && <span className="break-words text-muted-foreground">Motivo: {row.reversal.reason}</span>}
                    {row.earlier && (
                      <Badge variant="pending" className="mt-1">
                        Fecha anterior
                      </Badge>
                    )}
                  </div>
                  <span className={cn('font-bold whitespace-nowrap tabular-nums', row.net > 0n && 'text-income')}>
                    {signedAmount(row)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Section>
    </main>
  );
}
