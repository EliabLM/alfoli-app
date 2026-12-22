import { AlertTriangle, ClipboardCheck, Plus } from 'lucide-react';
import type { NextMeeting } from '@/domain/home';
import { formatPesos } from '@/domain/money';
import { cn } from '@/lib/utils';
import { RECORD_TITHE_PATH } from '../libro/record-tithe-path';
import { NeedsConnectionNote, OnlineLinkButton } from '../offline/needs-connection';

const RECONCILIATION_HREF = '/conciliacion';

const BUTTON = 'h-11 flex-auto';

const NOTE = 'next-meeting-needs-connection';

function Figure({ label, amount, total = false }: { label: string; amount: bigint; total?: boolean }) {
  return (
    <div className={cn('col-span-2 grid grid-cols-subgrid items-baseline gap-x-3', total && 'border-t border-border pt-1.5')}>
      <dt className={cn(total && 'font-semibold')}>{label}</dt>
      <dd className={cn('text-right tabular-nums', total && 'font-serif text-2xl font-bold')}>{formatPesos(amount)}</dd>
    </div>
  );
}

export function NextMeetingBlock({ nextMeeting, canWrite }: { nextMeeting: NextMeeting; canWrite: boolean }) {
  const { title, skippedWarning, pending, open, nextStep } = nextMeeting;
  const recordTithe = (
    <OnlineLinkButton href={RECORD_TITHE_PATH} note={NOTE} size="lg" variant={open ? 'outline' : 'default'} className={BUTTON}>
      <Plus aria-hidden="true" />
      Registrar diezmo
    </OnlineLinkButton>
  );

  return (
    <section aria-labelledby="next-meeting" className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-col gap-0.5">
        <h2 id="next-meeting" className="text-xl leading-[26px] font-semibold">
          Para la próxima reunión
        </h2>
        <span className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{title}</span>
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
          <span className="min-w-0 [overflow-wrap:anywhere]">{open.label}</span>
        </div>
      )}

      {canWrite && (
        <div className="flex flex-wrap gap-2">
          {open ? (
            <>
              <OnlineLinkButton href={RECONCILIATION_HREF} note={NOTE} size="lg" className={BUTTON}>
                Continuar
              </OnlineLinkButton>
              {recordTithe}
            </>
          ) : (
            <>
              {recordTithe}
              <OnlineLinkButton href={RECONCILIATION_HREF} note={NOTE} size="lg" variant="outline" className={BUTTON}>
                Empezar conteo
              </OnlineLinkButton>
            </>
          )}
          <NeedsConnectionNote id={NOTE} className="w-full" />
        </div>
      )}
    </section>
  );
}
