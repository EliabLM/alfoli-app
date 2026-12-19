import { shortUrl } from './public-pages';
import type { ChurchLegalData, Segment } from './legal-texts';

export const LEGEND_KINDS = ['ENVELOPE', 'STAMP'] as const;

export type LegendKind = (typeof LEGEND_KINDS)[number];

export type LegendFields = { church: ChurchLegalData; policyUrl: string | null };

export type EnvelopeLegend = { kind: LegendKind; lines: Segment[][]; signature: string; missingContact: boolean };

export const LEGEND_LABELS: Record<LegendKind, string> = { ENVELOPE: 'Sobre · 6 líneas', STAMP: 'Sello · 4 líneas' };

const SIGNATURES: Record<LegendKind, string> = {
  ENVELOPE: '[ ] Autorizo     Nombre: ______________________   Firma: ______________   Fecha: ________',
  STAMP: '[ ] Autorizo   Nombre: ____________  Firma: ____________  Fecha: ______',
};

const FILE_PREFIX: Record<LegendKind, string> = { ENVELOPE: 'leyenda-sobre', STAMP: 'leyenda-sello' };

const FORBIDDEN_IN_FILE_NAMES = /[\\/:*?"<>|\u0000-\u001f]/g;

export function isLegendKind(value: string): value is LegendKind {
  return (LEGEND_KINDS as readonly string[]).includes(value);
}

const text = (value: string): Segment => ({ text: value });

const gap = (label: string): Segment => ({ text: `[por completar: ${label}]`, kind: 'gap' });

const filled = (value: string | null, label: string): Segment => (value ? { text: value, kind: 'church' } : gap(label));

export function renderEnvelopeLegend(kind: LegendKind, fields: LegendFields): EnvelopeLegend {
  const { church, policyUrl } = fields;
  const name = { text: church.name, kind: 'church' } satisfies Segment;
  const nit = church.nit ? [text(', '), { text: `NIT ${church.nit}`, kind: 'church' } satisfies Segment] : [];
  const city = filled(church.city, 'ciudad de la iglesia');
  const contact = filled(church.contact, 'contacto para consultas');
  const phone = filled(church.phone, 'teléfono de la iglesia');
  const policy: Segment = policyUrl ? { text: shortUrl(policyUrl), kind: 'church' } : gap('dirección de la política');
  const missingContact = !church.contact;

  if (kind === 'STAMP') {
    return {
      kind,
      lines: [
        [name, text(' usará su nombre, diezmos y ofrendas solo para su contabilidad (app Alfolí). Son datos sensibles: autorizar es voluntario; si no marca, se registra sin nombre.')],
        [text('Solo los ven tesorero y pastores; no van a terceros. Puede conocer, corregir, pedir borrar y retirar el permiso.')],
        [text('Consultas: '), contact, text(', tel. '), phone, text('. Política: '), policy, text('. Menores de 18: no marquen.')],
      ],
      signature: SIGNATURES[kind],
      missingContact,
    };
  }
  return {
    kind,
    lines: [
      [name, ...nit, text(', '), city, text(', usará su nombre y sus diezmos y ofrendas (monto y fecha) solo para su contabilidad, en la app Alfolí.')],
      [text('Son datos sensibles: revelan sus creencias. Autorizar es voluntario; si no marca, su aporte se recibe igual y se registra sin su nombre.')],
      [text('Solo los ven el tesorero y los pastores. No se entregan a terceros sin su permiso.')],
      [text('Puede conocer, corregir y pedir borrar sus datos, y retirar este permiso.')],
      [text('Consultas: '), contact, text(', tel. '), phone, text('. Política completa: '), policy, text('.')],
      [text('Menores de 18 años: no marquen; su aporte se registra sin nombre.')],
    ],
    signature: SIGNATURES[kind],
    missingContact,
  };
}

export function legendText(legend: EnvelopeLegend): string {
  const lines = legend.lines.map((line) => line.map((segment) => segment.text).join(''));
  return [...lines, '', legend.signature].join('\n');
}

export function legendFileName(kind: LegendKind, churchName: string): string {
  const name = churchName.replace(FORBIDDEN_IN_FILE_NAMES, ' ').replace(/\s+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
  return `${FILE_PREFIX[kind]}-${name || 'Iglesia'}.txt`;
}
