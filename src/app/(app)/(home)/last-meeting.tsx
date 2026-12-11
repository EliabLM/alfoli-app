import Link from 'next/link';
import { Check, ChevronRight } from 'lucide-react';
import type { LastMeeting } from '@/domain/home';
import { formatPesos } from '@/domain/money';
import { cn } from '@/lib/utils';

// Última reunión, the block of the home page with the last meeting as its sheet
// (Design, «Inicio · spec 181»; issue 184). The whole card opens its minutes.
// The figures and the words come from the domain (../../../domain/home.ts).

/** A line of the sheet: one row, so the rule above a total runs under both columns. */
function Line({ label, amount, className, big = false }: { label: string; amount: bigint; className?: string; big?: boolean }) {
  return (
    <div className={cn('col-span-2 grid grid-cols-subgrid items-baseline gap-x-3', className)}>
      <dt>{label}</dt>
      <dd className={cn('text-right tabular-nums', big && 'font-serif text-[22px] font-bold')}>{formatPesos(amount)}</dd>
    </div>
  );
}

export function LastMeetingBlock({ lastMeeting }: { lastMeeting: LastMeeting }) {
  const { reconciliationId, fortnight, meeting, summary, differences } = lastMeeting;

  return (
    <Link
      href={`/conciliacion/${reconciliationId}`}
      aria-labelledby="last-meeting"
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 hover:border-input"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="last-meeting" className="text-xl leading-[26px] font-semibold">
            Última reunión
          </h2>
          <span className="text-sm text-muted-foreground">
            {fortnight} · <span className="whitespace-nowrap">{meeting}</span>
          </span>
        </div>
        <span className="flex items-center gap-0.5 text-sm font-semibold whitespace-nowrap text-primary">
          Ver acta
          <ChevronRight aria-hidden="true" className="size-4" />
        </span>
      </div>

      <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-[15px]">
        <Line label="Diezmo" amount={summary.tithes} />
        <Line label="Ofrenda" amount={summary.offerings} />
        <Line label="Total quincena" amount={summary.fortnight} className="border-t border-border pt-1.5 font-semibold" />
        <Line label="Saldo anterior" amount={summary.previous} />
        <Line label="Total" amount={summary.total} className="border-t-[3px] border-double border-border pt-1.5 font-semibold" />
        <Line label="Repartido" amount={summary.distributed} />
        <Line label="Queda" amount={summary.left} className="font-semibold" big />
      </dl>

      {differences.length === 0 ? (
        <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-accent px-2.5 py-1 text-[13px] font-semibold text-accent-foreground">
          <Check aria-hidden="true" className="size-3.5" />
          Cuadró
        </span>
      ) : (
        <ul className="flex flex-col gap-2">
          {differences.map(({ accountId, account, difference, note }) => (
            <li key={accountId} className="flex flex-col gap-0.5 rounded-[10px] bg-warning-soft px-3 py-2.5 text-sm break-words text-warning">
              <b>
                {account}: {difference}
              </b>
              {note && <span>{note}</span>}
            </li>
          ))}
        </ul>
      )}
    </Link>
  );
}
