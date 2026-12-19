import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { renderEnvelopeLegend } from '@/domain/envelope-legend';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { readEnvelopeLegend } from '@/server/envelope-legend';
import { getEnabledFlags, requireFlagOn } from '@/server/page-flags';
import { publicBaseUrl } from '@/server/public-url';
import { LegendView } from './legend-view';

export const metadata: Metadata = { title: 'Leyenda del sobre' };

export default async function EnvelopeLegendPage() {
  await requireFlagOn('envelope-legend');
  const { user, church } = await requireAppAccess();
  if (church?.role !== 'TREASURER') notFound();
  const fields = await readEnvelopeLegend(getDb(), user.id, publicBaseUrl());
  const enabled = await getEnabledFlags();

  return (
    <LegendView
      legends={{ ENVELOPE: renderEnvelopeLegend('ENVELOPE', fields), STAMP: renderEnvelopeLegend('STAMP', fields) }}
      policyUrl={fields.policyUrl}
      detailsHref={enabled.has('church-details') ? '/iglesia' : null}
    />
  );
}
