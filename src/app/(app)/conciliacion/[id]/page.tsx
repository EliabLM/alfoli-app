import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { dayLabel, localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getMinutes } from '@/server/treasury';
import { MinutesView } from './minutes-view';

export const metadata: Metadata = { title: 'Acta' };

export default async function MinutesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const minutes = await getMinutes(getDb(), current.user.id, id);
  if (!minutes) notFound();
  return <MinutesView minutes={minutes} churchName={current.church.name} printedOn={dayLabel(localDate(new Date()))} />;
}
