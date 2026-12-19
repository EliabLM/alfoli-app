import type { PublicDocument as Document } from '@/domain/public-documents';

export function PublicDocument({ document }: { document: Document }) {
  return <article>{document.title}</article>;
}
