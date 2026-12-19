import type { AlfoliContact, ChurchLegalData, LegalBlock, OutlineEntry, PolicyLinks } from './legal-texts';

export type PublicDocumentKind = 'TERMS' | 'ALFOLI' | 'CHURCH_POLICY';

export type PublicDocument = { title: string; blocks: LegalBlock[]; outline: OutlineEntry[] };

export type PublicDocumentFields = { church: ChurchLegalData | null; alfoli: AlfoliContact; links: PolicyLinks };

export function publicDocument(kind: PublicDocumentKind, fields: PublicDocumentFields): PublicDocument {
  void kind;
  void fields;
  return { title: '', blocks: [], outline: [] };
}
