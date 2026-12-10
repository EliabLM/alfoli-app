import Link from 'next/link';
import { AlertTriangle, ClipboardCheck, Plus } from 'lucide-react';
import type { NextMeeting } from '@/domain/home';
import { formatPesos } from '@/domain/money';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// Para la próxima reunión, the first block of the home page (Design, «Inicio ·
// spec 181»; issue 182). The figures and the words come from the domain
// (../../../domain/home.ts): this only lays them out.

/** Where «Registrar diezmo» goes: the book, with the panel open on the tithes fund. */
export const RECORD_TITHE_HREF = '/libro?registrar=diezmo';
const RECONCILIATION_HREF = '/conciliacion';

// Each button starts at the width of its text: side by side while both fit, one per row when they do not.
const BUTTON = 'h-11 flex-auto';

/** A line of the sheet: one row, so the line above the total runs under both columns. */
function Figure({ label, amount, total = false }: { label: string; amount: bigint; total?: boolean }) {
  return (
    <div className={cn('col-span-2 grid grid-cols-subgrid items-baseline gap-x-3', total && 'border-t border-border pt-1.5')}>
      <dt className={cn(total && 'font-semibold')}>{label}</dt>
      <dd className={cn('text-right tabular-nums', total && 'font-serif text-2xl font-bold')}>{formatPesos(amount)}</dd>
    </div>
  );
}

export function NextMeetingBlock({ nextMeeting, canWrite }: { nextMeeting: NextMeeting; canWrite: boolean }) {
  const { fortnight, skippedWarning, pending, open, nextStep } = nextMeeting;
  const recordTithe = (
    <Button asChild size="lg" variant={open ? 'outline' : 'default'} className={BUTTON}>
      <Link href={RECORD_TITHE_HREF}>
        <Plus aria-hidden="true" />
        Registrar diezmo
      </Link>
    </Button>
  );

  return (
    <section aria-labelledby="next-meeting" className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-col gap-0.5">
        <h2 id="next-meeting" className="text-xl leading-[26px] font-semibold">
          Para la próxima reunión
        </h2>
        <span className="text-sm text-muted-foreground">{fortnight}</span>
      </div>

      {skippedWarning && (
        <div role="status" className="flex gap-2 rounded-[10px] bg-warning-soft px-3 py-2.5 text-sm leading-5 text-warning">
          <AlertTriangle aria-hidden="true" className="mt-px size-[18px] flex-none" />
          <span>{skippedWarning}</span>
        </div>
      )}

      {pending ? (
        <>
          <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-[15px]">
            <Figure label="Diezmo" amount={pending.tithes} />
            <Figure label="Ofrenda" amount={pending.offerings} />
            <Figure label="Total" amount={pending.total} total />
          </dl>
          {pending.count && <span className="text-[13px] text-muted-foreground">{pending.count}</span>}
        </>
      ) : nextStep ? (
        <p className="rounded-[10px] bg-accent p-3 text-[15px] font-medium text-accent-foreground">{nextStep}</p>
      ) : (
        <p className="text-[15px] text-muted-foreground">Aún no hay nada registrado para esta quincena.</p>
      )}

      {open && (
        <div className="flex items-center gap-2 rounded-[10px] bg-info-soft px-3 py-2.5 text-sm font-semibold text-info">
          <ClipboardCheck aria-hidden="true" className="size-[18px] flex-none" />
          <span>{open.label}</span>
        </div>
      )}

      {canWrite && (
        <div className="flex flex-wrap gap-2">
          {open ? (
            <>
              <Button asChild size="lg" className={BUTTON}>
                <Link href={RECONCILIATION_HREF}>Continuar</Link>
              </Button>
              {recordTithe}
            </>
          ) : (
            <>
              {recordTithe}
              <Button asChild size="lg" variant="outline" className={BUTTON}>
                <Link href={RECONCILIATION_HREF}>Empezar conteo</Link>
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
