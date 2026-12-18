export const LEGAL_TEXT_TYPES = ['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE'] as const;

export type LegalTextType = (typeof LEGAL_TEXT_TYPES)[number];

export type LegalRole = 'TREASURER' | 'PASTOR';

export const LEGAL_TEXT_VERSIONS: Record<LegalTextType, string> = { TERMS: '', ALFOLI_NOTICE: '', CHURCH_NOTICE: '' };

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

export type LegalFields = { church: ChurchLegalData; alfoli: AlfoliContact };

export type Segment = { text: string; bold?: boolean; kind?: 'church' | 'alfoli' | 'gap' };

export type LegalBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; segments: Segment[] }
  | { kind: 'paragraph'; segments: Segment[] }
  | { kind: 'list'; ordered: boolean; items: Segment[][] };

export type AcceptedText = { type: LegalTextType | null; version: string | null };

export type LegalTextCard = { type: LegalTextType; title: string; summary: string; acceptedBy: 'church' | 'user'; version: string };

export type LegalAcceptancePlan = { ok: true; types: LegalTextType[]; representsChurch: boolean } | { ok: false; errors: string[] };

export function legalTextCards(_churchName: string): LegalTextCard[] {
  return [];
}

export function renderLegalText(_type: LegalTextType, _fields: LegalFields): LegalBlock[] {
  return [];
}

export function acceptanceLabel(_type: LegalTextType, _church: ChurchLegalData): Segment[] {
  return [];
}

export function pendingLegalTexts(_role: LegalRole, _accepted: AcceptedText[]): LegalTextType[] {
  return [];
}

export function planLegalAcceptance(_input: { pending: LegalTextType[]; marked: LegalTextType[]; churchName: string }): LegalAcceptancePlan {
  return { ok: false, errors: [] };
}

export function acceptanceKey(_type: LegalTextType, _version: string): string {
  return '';
}

export function missingChurchData(_church: ChurchLegalData): string[] {
  return [];
}

export function legalSeenToken(_userId: string): string {
  return '';
}

export function mustVisitLegalTexts(_input: { role: LegalRole; accepted: AcceptedText[]; seenToken: string | null; userId: string }): boolean {
  return false;
}
