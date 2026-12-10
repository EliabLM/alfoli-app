import { useId } from 'react';
import { countedCashMessage } from '@/domain/count';
import type { MinutesControl as Control } from '@/domain/minutes';
import { formatPesos } from '@/domain/money';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { DifferenceBadge } from '../real-money-section';

// The control at the end of the minutes, as the Design (spec 175, ticket 177):
// dashed, so it reads as the record it is and does not get in the way. A card
// per account, side by side where there is room, and one of the counted cash.

function Figure({ label, children, strong = false }: { label: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={strong ? 'text-right font-semibold tabular-nums' : 'text-right tabular-nums'}>{children}</dd>
    </>
  );
}

function Check({ name, badge, note, children }: { name: string; badge: React.ReactNode; note?: string | null; children: React.ReactNode }) {
  const id = useId();
  return (
    <Card role="group" aria-labelledby={id} className="flex flex-col gap-1.5 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 id={id} className="min-w-0 text-[15px] font-bold break-words">
          {name}
        </h3>
        {badge}
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-sm">{children}</dl>
      {note && <p className="text-[13px] break-words text-muted-foreground">Nota: {note}</p>}
    </Card>
  );
}

export function MinutesControl({ control: { accounts, countedCash } }: { control: Control }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2.5 rounded-2xl border border-dashed border-input p-4">
      <div>
        <h2 id={id} className="font-serif text-xl font-semibold">
          Control
        </h2>
        <p className="text-[13px] text-muted-foreground">Lo que dijo el libro y la plata que había al cerrar.</p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-2.5">
        {accounts.map((line) => (
          <Check key={line.accountId} name={line.name} badge={<DifferenceBadge difference={line.difference} />} note={line.note}>
            <Figure label="Según el libro">{formatPesos(line.expected)}</Figure>
            <Figure label="Plata real" strong>
              {line.real === null ? 'Sin anotar' : formatPesos(line.real)}
            </Figure>
          </Check>
        ))}
      </div>
      {countedCash && (
        <Check
          name="Efectivo contado"
          badge={
            <Badge variant={countedCash.status === 'SQUARE' ? 'reconciled' : 'pending'} className="tabular-nums">
              {countedCashMessage(countedCash).title}
            </Badge>
          }
        >
          <Figure label="Registrado en efectivo">{formatPesos(countedCash.registered)}</Figure>
          <Figure label="Contado en la reunión" strong>
            {formatPesos(countedCash.counted!)}
          </Figure>
        </Check>
      )}
    </section>
  );
}
