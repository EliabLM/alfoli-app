import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { formatPesos } from '@/domain/money';
import { dayLabel } from '@/domain/time';
import { Card } from '@/components/ui/card';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getLedger } from '@/server/treasury';
import { ReversalForm } from './reversal-form';

export const metadata: Metadata = { title: 'Anular movimiento · Alfolí' };

const CHANNEL_LABEL = { CASH: 'Efectivo', TRANSFER: 'Transferencia' } as const;

/** What is about to be reversed, and why (stories 37 and 38). */
export default async function ReverseEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const current = await requireAppAccess();
  // Only the treasurer changes the book; what cannot be reversed (or is not of the church) goes back to it.
  if (!current.church || current.church.role !== 'TREASURER') redirect('/libro');
  const row = (await getLedger(getDb(), current.user.id)).rows.find((candidate) => candidate.id === id);
  if (!row?.reversible) redirect('/libro');

  const data = [
    ['Concepto', row.memberName ? `${row.concept} · ${row.memberName}` : row.concept],
    ['Fecha', dayLabel(row.date)],
    ['Monto', formatPesos(row.amount)],
    ['Fondo', row.transfer?.toFundName ? `${row.fundName} → ${row.transfer.toFundName}` : row.fundName],
    [
      'Medio',
      row.transfer?.toChannel ? `${CHANNEL_LABEL[row.channel]} → ${CHANNEL_LABEL[row.transfer.toChannel]}` : CHANNEL_LABEL[row.channel],
    ],
  ];

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 pt-4 pb-12 md:px-8 md:pt-7">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Anular movimiento</h1>
        <p className="text-sm text-muted-foreground">
          Un movimiento conciliado no se edita ni se borra. Se registra un movimiento inverso, que queda pendiente hasta la siguiente
          conciliación; el original sigue en el libro.
        </p>
      </div>
      <Card asChild className="divide-y divide-secondary px-3.5 py-1">
        <dl>
          {data.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3 py-2.5 text-sm">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 text-right font-semibold break-words tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <ReversalForm entryId={row.id} />
    </main>
  );
}
