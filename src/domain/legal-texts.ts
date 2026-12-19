import { ALFOLI_NOTICE_SOURCE } from './legal-text-sources/alfoli-notice';
import { CHURCH_NOTICE_SOURCE } from './legal-text-sources/church-notice';
import { localDate, longDayLabel } from './time';
import { TERMS_SOURCE } from './legal-text-sources/terms';
import { ALFOLI_POLICY_SOURCE } from './legal-text-sources/alfoli-policy';
import { CHURCH_POLICY_SOURCE } from './legal-text-sources/church-policy';

export const LEGAL_TEXT_TYPES = ['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE'] as const;

export type LegalTextType = (typeof LEGAL_TEXT_TYPES)[number];

export type LegalRole = 'TREASURER' | 'PASTOR';

export const LEGAL_TEXT_VERSIONS: Record<LegalTextType, string> = { TERMS: '1', ALFOLI_NOTICE: '1', CHURCH_NOTICE: '1' };

export const LEGAL_TEXT_PUBLISHED = 'diciembre de 2026';

export type ChurchLegalData = {
  name: string;
  nit: string | null;
  city: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  representative: string | null;
  contact: string | null;
};

export type AlfoliContact = { address: string | null; city: string | null; phone: string | null; email: string | null };

export type PolicyLinks = { churchPolicy: string | null; alfoliPolicy: string | null };

export type LegalFields = { church: ChurchLegalData | null; alfoli: AlfoliContact; links?: PolicyLinks };

export type Segment = { text: string; bold?: boolean; kind?: 'church' | 'alfoli' | 'gap' | 'blank'; href?: string };

export const POLICY_TYPES = ['ALFOLI_POLICY', 'CHURCH_POLICY'] as const;

export type PolicyType = (typeof POLICY_TYPES)[number];

export type RenderableText = LegalTextType | PolicyType;

export type OutlineEntry = { id: string; title: string; level: 2 | 3 };

export type LegalBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; segments: Segment[]; anchor?: string }
  | { kind: 'paragraph'; segments: Segment[] }
  | { kind: 'list'; ordered: boolean; items: Segment[][] };

export type AcceptedText = { type: LegalTextType | null; version: string | null };

export type LegalTextCard = { type: LegalTextType; title: string; summary: string; acceptedBy: 'church' | 'user'; version: string };

export type LegalAcceptancePlan = { ok: true; types: LegalTextType[]; representsChurch: boolean } | { ok: false; errors: string[] };

const SOURCES: Record<RenderableText, string> = {
  TERMS: TERMS_SOURCE,
  ALFOLI_NOTICE: ALFOLI_NOTICE_SOURCE,
  CHURCH_NOTICE: CHURCH_NOTICE_SOURCE,
  ALFOLI_POLICY: ALFOLI_POLICY_SOURCE,
  CHURCH_POLICY: CHURCH_POLICY_SOURCE,
};

const SHORT_TITLES: Record<LegalTextType, string> = {
  TERMS: 'Términos de servicio y contrato de transmisión',
  ALFOLI_NOTICE: 'Aviso de privacidad de Alfolí',
  CHURCH_NOTICE: 'Aviso de privacidad de la iglesia',
};

export function legalTextTitle(type: string): string {
  return SHORT_TITLES[type as LegalTextType] ?? type;
}

const SUMMARIES: Record<LegalTextType, string> = {
  TERMS:
    'Cómo funciona Alfolí y el contrato que exige la ley: la iglesia es responsable de los datos de sus miembros y Alfolí los trata por cuenta de ella.',
  ALFOLI_NOTICE: 'Qué hace Alfolí con sus datos de usuario: su nombre, su correo, su clave cifrada y la bitácora de lo que hace.',
  CHURCH_NOTICE: 'Lo que la iglesia les dice a sus miembros: qué guarda de sus diezmos y ofrendas, para qué y a quién acudir.',
};

const ACCEPTED_BY: Record<LegalTextType, 'church' | 'user'> = { TERMS: 'church', ALFOLI_NOTICE: 'user', CHURCH_NOTICE: 'church' };

export function legalTextCards(churchName: string): LegalTextCard[] {
  return LEGAL_TEXT_TYPES.map((type) => ({
    type,
    title: type === 'CHURCH_NOTICE' ? `Aviso de privacidad de ${churchName}` : SHORT_TITLES[type],
    summary: SUMMARIES[type],
    acceptedBy: ACCEPTED_BY[type],
    version: LEGAL_TEXT_VERSIONS[type],
  }));
}

export function legalTextPublished(version: string): string {
  return `Versión ${version} · ${LEGAL_TEXT_PUBLISHED}`;
}

const gap = (label: string): Segment => ({ text: `[por completar: ${label}]`, kind: 'gap' });

function fill(value: string | null, kind: 'church' | 'alfoli', label: string): Segment {
  return value ? { text: value, kind } : gap(label);
}

const CHURCH_FIELDS = new Set([
  'NOMBRE DE LA IGLESIA',
  'CIUDAD',
  'REPRESENTANTE LEGAL O PASTOR',
  'CORREO DE LA IGLESIA',
  'TELÉFONO DE LA IGLESIA',
  'DIRECCIÓN DE LA IGLESIA',
  'CONTACTO PARA CONSULTAS',
]);

const blank = (text: string): Segment => ({ text, kind: 'blank' });

function link(url: string | null | undefined, kind: 'church' | 'alfoli', label: string): Segment {
  return url ? { text: url, kind, href: url } : gap(label);
}

function fieldOf(name: string, { church, alfoli, links }: LegalFields): Segment | null {
  if (!church) {
    if (name === 'NIT [NIT, si tiene]') return blank('NIT [número, si lo tiene]');
    return CHURCH_FIELDS.has(name) ? blank(`[${name.toLowerCase()}]`) : fieldOfAlfoli(name, alfoli, links);
  }
  switch (name) {
    case 'NOMBRE DE LA IGLESIA':
      return { text: church.name, kind: 'church' };
    case 'NIT [NIT, si tiene]':
      return { text: church.nit ? `NIT ${church.nit}` : 'sin NIT', kind: 'church' };
    case 'CIUDAD':
      return fill(church.city, 'church', 'ciudad de la iglesia');
    case 'REPRESENTANTE LEGAL O PASTOR':
      return fill(church.representative, 'church', 'representante legal o pastor responsable');
    case 'CORREO DE LA IGLESIA':
      return fill(church.email, 'church', 'correo de la iglesia');
    case 'TELÉFONO DE LA IGLESIA':
      return fill(church.phone, 'church', 'teléfono de la iglesia');
    case 'DIRECCIÓN DE LA IGLESIA':
      return fill(church.address, 'church', 'dirección de la iglesia');
    case 'CONTACTO PARA CONSULTAS':
      return fill(church.contact || [church.email, church.phone].filter(Boolean).join(', ') || null, 'church', 'contacto para consultas');
    default:
      return fieldOfAlfoli(name, alfoli, links);
  }
}

function fieldOfAlfoli(name: string, alfoli: AlfoliContact, links: PolicyLinks | undefined): Segment | null {
  switch (name) {
    case 'DÓNDE CONSULTAR LA POLÍTICA':
      return link(links?.churchPolicy, 'church', 'dónde consultar la política');
    case 'CORREO DE ELIAB':
      return fill(alfoli.email, 'alfoli', 'correo de Alfolí');
    case 'TELÉFONO DE ELIAB':
      return fill(alfoli.phone, 'alfoli', 'teléfono de Alfolí');
    case 'DIRECCIÓN DE ELIAB':
      return fill(alfoli.address, 'alfoli', 'dirección de Alfolí');
    case 'CIUDAD DE ELIAB':
      return fill(alfoli.city, 'alfoli', 'ciudad de Alfolí');
    case 'ENLACE A LA POLÍTICA DE ALFOLÍ':
    case 'ENLACE A LA POLÍTICA EN ALFOLÍ':
      return link(links?.alfoliPolicy, 'alfoli', 'enlace a la política de Alfolí');
    default:
      return null;
  }
}

const INLINE = /\*\*(.+?)\*\*|NIT (\[NIT, si tiene\])|\[([^\]]+)\]/g;

function inline(text: string, fields: LegalFields): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > last) segments.push({ text: text.slice(last, match.index) });
    if (match[1] !== undefined) segments.push({ text: match[1], bold: true });
    else {
      const name = match[2] ? 'NIT [NIT, si tiene]' : match[3];
      segments.push(fieldOf(name, fields) ?? { text: match[0] });
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last) });
  return segments;
}

export function renderLegalText(type: RenderableText, fields: LegalFields): LegalBlock[] {
  const blocks: LegalBlock[] = [];
  let paragraph: string[] = [];
  let sections = 0;
  const flush = () => {
    if (paragraph.length > 0) blocks.push({ kind: 'paragraph', segments: inline(paragraph.join(' '), fields) });
    paragraph = [];
  };
  for (const line of SOURCES[type].split('\n')) {
    const heading = /^(#{1,3}) (.+)$/.exec(line);
    const bullet = /^- (.+)$/.exec(line);
    const numbered = /^\d+\. (.+)$/.exec(line);
    if (heading) {
      flush();
      const level = heading[1].length as 1 | 2 | 3;
      const anchor = level === 1 ? undefined : `seccion-${++sections}`;
      blocks.push({ kind: 'heading', level, segments: inline(heading[2], fields), ...(anchor && { anchor }) });
    } else if (bullet || numbered) {
      flush();
      const ordered = Boolean(numbered);
      const item = inline((bullet ?? numbered)![1], fields);
      const previous = blocks.at(-1);
      if (previous?.kind === 'list' && previous.ordered === ordered) previous.items.push(item);
      else blocks.push({ kind: 'list', ordered, items: [item] });
    } else if (line.trim() === '') flush();
    else paragraph.push(line.trim());
  }
  flush();
  return blocks;
}

export function outlineOf(blocks: LegalBlock[]): OutlineEntry[] {
  return blocks.flatMap((block) =>
    block.kind === 'heading' && block.anchor && block.level !== 1
      ? [{ id: block.anchor, title: block.segments.map((segment) => segment.text).join(''), level: block.level }]
      : [],
  );
}

const LABELS: Record<LegalTextType, string> = {
  TERMS:
    'Soy tesorero de [NOMBRE DE LA IGLESIA] y actúo en nombre de [REPRESENTANTE LEGAL O PASTOR]. Acepto, en nombre de la iglesia, los términos de servicio y el contrato de transmisión de datos de Alfolí, versión 1.',
  ALFOLI_NOTICE: 'Leí este aviso y autorizo el tratamiento de mis datos según la política de Alfolí.',
  CHURCH_NOTICE:
    'Acepto este aviso y la política de tratamiento de datos en nombre de [NOMBRE DE LA IGLESIA]. Alfolí guarda esta versión mientras la iglesia la use.',
};

export function acceptanceLabel(type: LegalTextType, church: ChurchLegalData): Segment[] {
  return inline(LABELS[type], { church, alfoli: { address: null, city: null, phone: null, email: null } });
}

export function pendingLegalTexts(role: LegalRole, accepted: AcceptedText[]): LegalTextType[] {
  if (role !== 'TREASURER') return [];
  return LEGAL_TEXT_TYPES.filter((type) => !accepted.some((text) => text.type === type && text.version === LEGAL_TEXT_VERSIONS[type]));
}

export function planLegalAcceptance(input: { pending: LegalTextType[]; marked: LegalTextType[]; churchName: string }): LegalAcceptancePlan {
  const missing = input.pending.filter((type) => !input.marked.includes(type));
  if (missing.length > 0) return { ok: false, errors: [`Falta marcar: ${missing.map((type) => SHORT_TITLES[type]).join('; ')}.`] };
  return { ok: true, types: input.pending, representsChurch: input.pending.includes('TERMS') };
}

export function acceptanceKey(type: LegalTextType, version: string): string {
  return `${type}:${version}`;
}

const REQUIRED_DATA = [
  ['city', 'la ciudad'],
  ['address', 'la dirección'],
  ['phone', 'el teléfono'],
  ['email', 'el correo'],
  ['representative', 'el representante legal o pastor responsable'],
] as const;

export function missingChurchData(church: ChurchLegalData): string[] {
  return REQUIRED_DATA.filter(([field]) => !church[field]).map(([, label]) => label);
}

export function legalSeenToken(userId: string): string {
  return [userId, ...LEGAL_TEXT_TYPES.map((type) => acceptanceKey(type, LEGAL_TEXT_VERSIONS[type]))].join('|');
}

export function mustVisitLegalTexts(input: { role: LegalRole; accepted: AcceptedText[]; seenToken: string | null; userId: string }): boolean {
  if (input.role === 'TREASURER') return pendingLegalTexts('TREASURER', input.accepted).length > 0;
  return input.seenToken !== legalSeenToken(input.userId);
}

export type AcceptanceRecord = { type: LegalTextType | null; version: string | null; acceptedAt: Date };

export type AcceptedTextLine = { type: LegalTextType; title: string; version: string; acceptedOn: string; readable: boolean; currentVersion: string };

export function acceptedTextLines(accepted: AcceptanceRecord[], churchName: string): AcceptedTextLine[] {
  const cards = legalTextCards(churchName);
  return cards.flatMap((card) => {
    const latest = accepted
      .filter((record) => record.type === card.type && record.version !== null)
      .sort((a, b) => b.acceptedAt.getTime() - a.acceptedAt.getTime())[0];
    if (!latest?.version) return [];
    return [
      {
        type: card.type,
        title: card.title,
        version: latest.version,
        acceptedOn: longDayLabel(localDate(latest.acceptedAt)),
        readable: latest.version === card.version,
        currentVersion: card.version,
      },
    ];
  });
}
