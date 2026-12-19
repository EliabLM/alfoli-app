import type { LegendKind } from '@/domain/envelope-legend';
import type { ChurchLegalData } from '@/domain/legal-texts';
import type { Db } from './db';

export type LegendFormat = 'TEXT' | 'PRINT';

export type EnvelopeLegendView = { church: ChurchLegalData; policyUrl: string | null };

export type LegendDownload = { fileName: string; text: string };

export async function readEnvelopeLegend(db: Db, userId: string, baseUrl: string): Promise<EnvelopeLegendView> {
  void db;
  void userId;
  void baseUrl;
  throw new Error('readEnvelopeLegend is not written yet');
}

export async function downloadEnvelopeLegend(
  db: Db,
  userId: string,
  input: { kind: LegendKind; format: LegendFormat; baseUrl: string },
): Promise<LegendDownload> {
  void db;
  void userId;
  void input;
  throw new Error('downloadEnvelopeLegend is not written yet');
}
