import {
  outlineOf,
  renderLegalText,
  type AlfoliContact,
  type ChurchLegalData,
  type LegalBlock,
  type OutlineEntry,
  type PolicyLinks,
} from './legal-texts';

export type PublicDocumentKind = 'TERMS' | 'ALFOLI' | 'CHURCH_POLICY';

export type PublicDocument = { title: string; blocks: LegalBlock[]; outline: OutlineEntry[] };

export type PublicDocumentFields = { church: ChurchLegalData | null; alfoli: AlfoliContact; links: PolicyLinks };

const textOf = (block: LegalBlock | undefined): string =>
  block?.kind === 'heading' ? block.segments.map((segment) => segment.text).join('') : '';

function anchored(blocks: LegalBlock[], anchor: string): LegalBlock[] {
  const [first, ...rest] = blocks;
  return first?.kind === 'heading' ? [{ ...first, anchor }, ...rest] : blocks;
}

export function publicDocument(kind: PublicDocumentKind, fields: PublicDocumentFields): PublicDocument {
  if (kind === 'ALFOLI') {
    const notice = anchored(renderLegalText('ALFOLI_NOTICE', fields), 'aviso');
    const policy = anchored(renderLegalText('ALFOLI_POLICY', fields), 'politica');
    const sections = outlineOf(policy.slice(1)).map((entry) => ({ ...entry, level: 3 as const }));
    return {
      title: textOf(notice[0]),
      blocks: [...notice, ...policy],
      outline: [
        { id: 'aviso', title: textOf(notice[0]), level: 2 },
        { id: 'politica', title: textOf(policy[0]), level: 2 },
        ...sections,
      ],
    };
  }
  const blocks = renderLegalText(kind === 'TERMS' ? 'TERMS' : 'CHURCH_POLICY', fields);
  return { title: textOf(blocks[0]), blocks, outline: outlineOf(blocks) };
}
