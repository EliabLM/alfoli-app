'use client';

import { activeRange, rangeTitle } from '@/domain/date-filters';
import type { LedgerFilters } from '@/domain/ledger-filters';
import { formatPesos } from '@/domain/money';
import type { RangeSummary } from '@/domain/range-summary';
import { cn } from '@/lib/utils';

const ONLY_DATES = 'Los gastos incluyen los traslados a los fondos.';
const ONLY_FILTERED = 'Cuenta solo lo filtrado. El saldo antes y al final salen con fechas y cuenta, sin más filtros.';
const ofAccount = (name: string) => `Es el resumen de ${name}, con sus traslados. El saldo de cada línea sigue siendo el del libro completo.`;

export function RangeSummaryCard({
  summary: { income, expense, balances },
  filters,
  accountName,
}: {
  summary: RangeSummary;
  filters: LedgerFilters;
  accountName?: string;
}) {
  const range = activeRange(filters);
  const figures = [
    balances && { label: range.from ? 'Saldo antes' : 'Saldo inicial', amount: formatPesos(balances.before) },
    { label: 'Ingresos', amount: income ? `+${formatPesos(income)}` : formatPesos(income), income: true },
    { label: 'Gastos', amount: formatPesos(-expense) },
    balances && { label: 'Saldo al final', amount: formatPesos(balances.after) },
  ].filter((figure) => figure !== null);
  const note = !balances ? ONLY_FILTERED : accountName ? ofAccount(accountName) : ONLY_DATES;

  return (
    <section aria-label="Resumen del rango" className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-card-foreground">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h2 className="font-sans text-[15px] leading-[22px] font-semibold">{rangeTitle(range)}</h2>
        {accountName && <span className="text-sm text-muted-foreground">{accountName}</span>}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
        {figures.map((figure) => (
          <div key={figure.label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-[13px] leading-[18px] text-muted-foreground">{figure.label}</dt>
            <dd className={cn('text-[17px] leading-[26px] font-bold whitespace-nowrap tabular-nums', 'income' in figure && 'text-income')}>
              {figure.amount}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-[13px] leading-[18px] text-muted-foreground">{note}</p>
    </section>
  );
}
