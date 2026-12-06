import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentChurch } from '@/server/current';
import { getDb } from '@/server/db';
import { listFunds } from '@/server/treasury';
import { AppHeader } from '../app-header';
import { FundItem, NewFundForm } from './fund-forms';

export const metadata: Metadata = { title: 'Fondos · Alfolí' };

export default async function FundsPage() {
  const current = await getCurrentChurch();
  if (!current) redirect('/login');
  if (!current.church) redirect('/');
  const canWrite = current.church.role === 'TREASURER';
  const funds = await listFunds(getDb(), current.user.id);

  return (
    <div className="min-h-dvh">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Fondos</h1>
        <p className="mt-1 text-stone-600">
          Separan la plata según su destino. Un fondo restringido avisa si su saldo queda en negativo.
        </p>
        {canWrite && <NewFundForm />}
        <ul className="mt-6 divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white">
          {funds.map((fund) => (
            <FundItem key={fund.id} fund={fund} canWrite={canWrite} />
          ))}
        </ul>
      </main>
    </div>
  );
}
