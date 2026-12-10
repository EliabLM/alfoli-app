import type { TotalsLine } from '@/domain/minutes';
import { formatPesos, type Cents } from '@/domain/money';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const COLUMNS = 'md:grid md:grid-cols-[1.4fr_1fr_1fr_1fr_1fr] md:gap-3';

const withSign = (amount: Cents) => (amount > 0n ? `+${formatPesos(amount)}` : formatPesos(amount));

/** A figure with its label on a phone; on a laptop the label is the header of the column. */
function Figure({ label, children, strong = false }: { label: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-3 md:justify-end">
      <dt className="text-muted-foreground md:sr-only">{label}</dt>
      <dd className={cn('text-right whitespace-nowrap tabular-nums', strong && 'font-bold')}>{children}</dd>
    </div>
  );
}

/** The totals by fund or by account: a block per line on a phone, columns on a laptop. */
export function Totals({ lines }: { lines: (Omit<TotalsLine, 'transfers'> & { name: string; transfers: Cents | null })[] }) {
  return (
    <Card className="px-3.5 py-1">
      <div aria-hidden="true" className={cn('hidden border-b border-border py-2 text-xs font-semibold text-muted-foreground', COLUMNS)}>
        <span />
        <span className="text-right">Ingresos</span>
        <span className="text-right">Gastos</span>
        <span className="text-right">Traslados</span>
        <span className="text-right">Saldo al cerrar</span>
      </div>
      <ul className="divide-y divide-secondary">
        {lines.map((line) => (
          <li key={line.id} className={cn('py-3 text-sm', COLUMNS)}>
            <h3 className="mb-1 font-semibold break-words md:mb-0">{line.name}</h3>
            <dl className="space-y-0.5 md:contents">
              <Figure label="Ingresos">{formatPesos(line.income)}</Figure>
              <Figure label="Gastos">{formatPesos(line.expense)}</Figure>
              {/* The total has no transfers: they only move money around. */}
              <Figure label="Traslados">{line.transfers === null ? '—' : withSign(line.transfers)}</Figure>
              <Figure label="Saldo al cerrar" strong>
                {formatPesos(line.balance)}
              </Figure>
            </dl>
          </li>
        ))}
      </ul>
    </Card>
  );
}
