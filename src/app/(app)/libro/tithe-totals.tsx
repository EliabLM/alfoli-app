import type { TitheTotals } from '@/domain/tithe-of-tithes';
import { formatPesos } from '@/domain/money';
import { dayLabel } from '@/domain/time';
import { cn } from '@/lib/utils';

// The totals of tithes of the Alfolí Design (spec 113, stories 34 to 37), above
// the envelopes and inside «Nuevo ingreso». The figures come from the domain.

/** 2026-11-30 → 30-nov. */
const shortDay = (date: string) => dayLabel(date).replace(/-\d{4}$/, '');

function previousMoment(closed: TitheTotals['previous']['closed']): string {
  if (!closed) return 'saldo inicial';
  return closed.opening ? 'al cargar los saldos iniciales' : `al cerrar la quincena del ${shortDay(closed.fortnight)}`;
}

function Figure({ label, amount, testId, detail }: { label: string; amount: bigint; testId: string; detail: string }) {
  return (
    <p className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[13px] text-muted-foreground">{label}</span>
      <b data-testid={testId} className="font-serif text-[clamp(18px,5.6vw,24px)] leading-[30px] tabular-nums">
        {formatPesos(amount)}
      </b>
      <span className="text-xs text-muted-foreground tabular-nums">{detail}</span>
    </p>
  );
}

export function TitheTotalsCard({ totals, className }: { totals: TitheTotals; className?: string }) {
  const { total, envelopes, transfers, reversals } = totals.fortnight;
  return (
    <section aria-label="Totales de diezmos" className={cn('grid grid-cols-2 gap-3 rounded-2xl border border-border bg-card px-4 py-3.5', className)}>
      <Figure
        label="Diezmos de la quincena"
        amount={total}
        testId="fortnight-tithes"
        detail={[
          `Sobres ${formatPesos(envelopes)}`,
          `transferencias ${formatPesos(transfers)}`,
          ...(reversals !== 0n ? [`anulaciones ${formatPesos(reversals)}`] : []),
        ].join(' · ')}
      />
      <Figure
        label="Saldo anterior del fondo de diezmos"
        amount={totals.previous.balance}
        testId="previous-tithes-balance"
        detail={`Efectivo y transferencia, ${previousMoment(totals.previous.closed)}`}
      />
    </section>
  );
}
