import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { listFunds } from '@/server/treasury';
import { Card } from '@/components/ui/card';
import { FundItem, NewFundForm } from './fund-forms';

export const metadata: Metadata = { title: 'Fondos · Alfolí' };

export default async function FundsPage() {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const canWrite = current.church.role === 'TREASURER';
  const funds = await listFunds(getDb(), current.user.id);

  return (
    <div>
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-[28px] leading-[34px] font-semibold">Fondos</h1>
        <p className="mt-1 text-muted-foreground">
          Separan el dinero según su destino. Un fondo restringido avisa si su saldo queda en negativo.
        </p>
        {canWrite && <NewFundForm />}
        <Card asChild className="mt-6 overflow-hidden">
          <ul className="divide-y divide-border">
          {funds.map((fund) => (
            <FundItem key={fund.id} fund={fund} canWrite={canWrite} />
          ))}
          </ul>
        </Card>
      </main>
    </div>
  );
}
