import { useId } from 'react';
import { formatPesos } from '@/domain/money';
import type { AccountDifference } from '@/domain/reconciliation';
import { Card } from '@/components/ui/card';
import { DifferenceBadge } from '../real-money-section';

// The real money of the minutes, as the Design (spec 155): a table of accounts
// where there is room; on a phone, the same lines one under the other.

const COLUMNS = '@2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)] @2xl:items-center @2xl:gap-3';

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 @2xl:justify-end">
      <dt className="@2xl:sr-only">{label}</dt>
      <dd className="text-right font-bold tabular-nums">{children}</dd>
    </div>
  );
}

function Account({ line }: { line: AccountDifference }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className={`grid grid-cols-1 gap-1 py-3 text-sm ${COLUMNS}`}>
      <h3 id={id} className="min-w-0 font-semibold break-words">
        {line.name}
      </h3>
      <dl className="contents">
        <Figure label="Según el libro">{formatPesos(line.expected)}</Figure>
        <Figure label="Plata real">{line.real === null ? 'Sin anotar' : formatPesos(line.real)}</Figure>
        <Figure label="Diferencia">
          <DifferenceBadge difference={line.difference} />
        </Figure>
      </dl>
      <p className="min-w-0 break-words text-muted-foreground">{line.note && `Nota: ${line.note}`}</p>
    </div>
  );
}

export function RealMoneyTable({ differences }: { differences: AccountDifference[] }) {
  return (
    <Card className="@container px-3.5">
      <div aria-hidden className={`hidden border-b border-border py-2 text-xs font-semibold text-muted-foreground uppercase @2xl:grid ${COLUMNS}`}>
        <span>Cuenta</span>
        <span className="text-right">Según el libro</span>
        <span className="text-right">Plata real</span>
        <span className="text-right">Diferencia</span>
        <span>Nota</span>
      </div>
      <div className="divide-y divide-secondary">
        {differences.map((line) => (
          <Account key={line.accountId} line={line} />
        ))}
      </div>
    </Card>
  );
}
