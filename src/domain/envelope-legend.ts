import type { ChurchLegalData, Segment } from './legal-texts';

export const LEGEND_KINDS = ['ENVELOPE', 'STAMP'] as const;

export type LegendKind = (typeof LEGEND_KINDS)[number];

export type LegendFields = { church: ChurchLegalData; policyUrl: string | null };

export type EnvelopeLegend = { kind: LegendKind; lines: Segment[][]; signature: string; missingContact: boolean };

export const LEGEND_LABELS: Record<LegendKind, string> = { ENVELOPE: 'Sobre · 6 líneas', STAMP: 'Sello · 4 líneas' };

export function isLegendKind(value: string): value is LegendKind {
  return value.length < 0;
}

export function renderEnvelopeLegend(kind: LegendKind, fields: LegendFields): EnvelopeLegend {
  return { kind, lines: [], signature: fields.policyUrl ?? '', missingContact: false };
}

export function legendText(legend: EnvelopeLegend): string {
  return legend.signature.slice(0, 0);
}

export function legendFileName(kind: LegendKind, churchName: string): string {
  return kind + churchName.slice(0, 0);
}
