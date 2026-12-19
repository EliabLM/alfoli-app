import { legendFileName, legendText, renderEnvelopeLegend, type LegendKind } from '@/domain/envelope-legend';
import type { ChurchLegalData } from '@/domain/legal-texts';
import { churchPolicyPath, publicUrl } from '@/domain/public-pages';
import type { Db } from './db';
import { flags } from './flags';
import type { Tx } from './tenancy';
import { asTreasurer, inChurchOf, NotAllowedError } from './treasury/context';

export type LegendFormat = 'TEXT' | 'PRINT';

export type EnvelopeLegendView = { church: ChurchLegalData; policyUrl: string | null };

export type LegendDownload = { fileName: string; text: string };

const ONLY_TREASURER = 'Solo el tesorero puede descargar la leyenda del sobre.';

async function loadLegend(tx: Tx, churchId: string, baseUrl: string): Promise<EnvelopeLegendView> {
  await flags.require(tx, churchId, 'envelope-legend');
  const { publicId, ...church } = await tx.church.findUniqueOrThrow({
    where: { id: churchId },
    select: { publicId: true, name: true, nit: true, city: true, address: true, phone: true, email: true, representative: true, contact: true },
  });
  const policyUrl = (await flags.publicEnabledIn(tx, 'public-legal-pages')) ? publicUrl(baseUrl, churchPolicyPath(publicId)) : null;
  return { church, policyUrl };
}

export function readEnvelopeLegend(db: Db, userId: string, baseUrl: string): Promise<EnvelopeLegendView> {
  return inChurchOf(db, userId, async ({ tx, churchId, role }) => {
    if (role !== 'TREASURER') throw new NotAllowedError(ONLY_TREASURER);
    return loadLegend(tx, churchId, baseUrl);
  });
}

export function downloadEnvelopeLegend(
  db: Db,
  userId: string,
  input: { kind: LegendKind; format: LegendFormat; baseUrl: string },
): Promise<LegendDownload> {
  const { kind, format, baseUrl } = input;
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const view = await loadLegend(tx, churchId, baseUrl);
    await tx.church.updateMany({ where: { id: churchId, legendDownloadedAt: null }, data: { legendDownloadedAt: new Date() } });
    await log({ action: 'church.legendDownloaded', entity: 'Church', entityId: churchId, after: { legend: kind, legendFormat: format } });
    return { fileName: legendFileName(kind, view.church.name), text: legendText(renderEnvelopeLegend(kind, view)) };
  });
}
