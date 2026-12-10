import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { reconciliationName } from '@/domain/reconciliation';
import { dayLabel } from '@/domain/time';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getMinutes } from '@/server/treasury';
import { BackLink } from '../../bitacora/back-link';
import { MinutesControl } from './minutes-control';
import { MinutesNav } from './minutes-nav';
import { MinutesBlocks, MinutesSummary } from './minutes-sheet';

export const metadata: Metadata = { title: 'Acta' };

const ROLE_LABEL = { TREASURER: 'Tesorero', PASTOR: 'Pastor' } as const;

const count = (n: number) => (n === 1 ? '1 movimiento' : `${n} movimientos`);

/**
 * The minutes (Acta) of one closed reconciliation, read as the sheet of the
 * meeting (spec 175): the summary of the fortnight next to the attendees, the
 * entries by blocks and, at the end, the control. The opening one has the same
 * design with its balances by account, and neither summary nor control.
 * Treasurer and pastors read the same screen: nothing here writes.
 */
export default async function MinutesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const minutes = await getMinutes(getDb(), current.user.id, id);
  if (!minutes) notFound();
  const { sheet, opening } = minutes;
  // The balances are dated at the last meeting on paper, not at the day they were loaded.
  const balancesDate = minutes.movements.find((row) => row.type === 'OPENING_BALANCE')?.date ?? minutes.meetingDate;

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pt-2 pb-8 md:pt-7">
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          <BackLink href="/conciliacion" label="Volver a las actas" />
          <h1 className="text-[22px] leading-7 font-semibold md:text-[28px] md:leading-[34px]">
            {opening ? 'Acta de apertura' : `Acta · ${reconciliationName(minutes)}`}
          </h1>
        </div>
        <p className="text-sm text-muted-foreground">
          {opening
            ? `Saldos iniciales · ${dayLabel(balancesDate)}`
            : `Reunión del ${dayLabel(minutes.meetingDate)} · ${count(minutes.entryCount)}`}
        </p>
        <div>
          <Badge variant="reconciled">{opening ? 'Apertura' : 'Cerrada'}</Badge>
        </div>
      </header>

      <MinutesNav neighbours={minutes.neighbours} />

      <div className={cn('grid items-start gap-4', !opening && 'md:grid-cols-2')}>
        {/* The opening one has no fortnight: only its opening balances. */}
        {!opening && <MinutesSummary summary={sheet.summary} />}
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

      {sheet.control && <MinutesControl control={sheet.control} />}
    </main>
  );
}
