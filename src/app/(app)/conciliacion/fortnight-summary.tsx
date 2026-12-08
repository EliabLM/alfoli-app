import type { FortnightSummary } from '@/domain/fortnight-summary';
import { formatPesos } from '@/domain/money';
import { cn } from '@/lib/utils';
import { previousMoment } from '../libro/tithe-totals';
import { NotLoaded } from '../load-state';
import type { Reloading } from '../use-reloadable';

// The summary of the fortnight (Resumen de la quincena), as the Design (spec
// 128): the five lines of the paper sheet. The figures come from the domain.

function Line({
  label,
  detail,
  amount,
  testId,
  className,
  amountClassName = 'text-lg',
}: {
  label: string;
  detail?: string;
  amount: bigint;
  testId: string;
  className?: string;
  amountClassName?: string;
}) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 py-2.5', className)}>
      <dt className="min-w-0 text-[15px]">
        {label}
        {detail && <span className="block text-xs font-normal text-muted-foreground">{detail}</span>}
      </dt>
      <dd data-testid={testId} className={cn('font-serif font-bold whitespace-nowrap tabular-nums', amountClassName)}>
        {formatPesos(amount)}
      </dd>
    </div>
  );
}

const previousDetail = ({ closed }: FortnightSummary['previous']) =>
  `Fondos de diezmos y de ofrendas${closed ? '' : ','} ${previousMoment(closed)}`;

export function FortnightSummaryLines({ summary, reloading }: { summary: FortnightSummary; reloading: Reloading }) {
  return (
    <>
      <NotLoaded reloading={reloading} what="el resumen" />
      {reloading.status === 'ready' && (
        <dl>
          <Line label="Diezmo" detail="Sobres y transferencias, anónimos incluidos" amount={summary.tithes} testId="summary-tithes" className="border-b border-border" />
          <Line label="Ofrenda" detail="En efectivo y por transferencia" amount={summary.offerings} testId="summary-offerings" className="border-b border-border" />
          <Line
            label="Total quincena"
            amount={summary.fortnight}
            testId="summary-fortnight"
            className="border-t-2 border-b border-t-foreground border-b-border font-bold"
            amountClassName="text-[22px]"
          />
          <Line label="Saldo anterior" detail={previousDetail(summary.previous)} amount={summary.previous.balance} testId="summary-previous" />
          <Line
            label="Total"
            amount={summary.total}
            testId="summary-total"
            className="border-t-2 border-foreground pb-0 font-bold"
            amountClassName="text-[30px]"
          />
        </dl>
      )}
    </>
  );
}
