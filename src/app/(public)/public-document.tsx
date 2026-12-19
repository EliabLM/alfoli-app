import { Segments } from '@/app/privacidad/legal-segments';
import type { LegalBlock } from '@/domain/legal-texts';
import type { PublicDocument as Document } from '@/domain/public-documents';
import { cn } from '@/lib/utils';

const HEADING_CLASSES = {
  h1: 'font-serif text-[28px] leading-9 font-semibold',
  h2: 'mt-7 text-xl leading-[26px] font-semibold scroll-mt-4',
  h3: 'mt-5 text-base leading-6 font-semibold scroll-mt-4',
  h4: 'mt-4 text-[15px] leading-6 font-semibold',
} as const;

type Tag = keyof typeof HEADING_CLASSES;

type Placed = { block: LegalBlock; tag: Tag | null };

function place(blocks: LegalBlock[]): Placed[] {
  const titles = blocks.filter((block) => block.kind === 'heading' && block.level === 1).length;
  let titleSeen = false;
  return blocks.map((block) => {
    if (block.kind !== 'heading') return { block, tag: null };
    const first = block.level === 1 && !titleSeen;
    if (block.level === 1) titleSeen = true;
    if (titles <= 1) return { block, tag: (['h1', 'h2', 'h3'] as const)[block.level - 1] };
    if (block.level === 1) return { block, tag: first ? 'h1' : 'h2' };
    return { block, tag: block.level === 2 ? 'h3' : 'h4' };
  });
}

function Blocks({ placed }: { placed: Placed[] }) {
  return (
    <div className="flex flex-col gap-3 text-[15px] leading-6">
      {placed.map(({ block, tag }, index) => {
        if (block.kind === 'heading' && tag) {
          const Tag = tag;
          return (
            <Tag key={index} id={block.anchor} className={cn(HEADING_CLASSES[Tag], Tag === 'h1' && 'mt-1')}>
              <Segments segments={block.segments} />
            </Tag>
          );
        }
        if (block.kind === 'list') {
          const List = block.ordered ? 'ol' : 'ul';
          return (
            <List key={index} className={cn('flex flex-col gap-1.5 pl-5', block.ordered ? 'list-decimal' : 'list-disc')}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>
                  <Segments segments={item} />
                </li>
              ))}
            </List>
          );
        }
        if (block.kind === 'paragraph') {
          return (
            <p key={index} className="[overflow-wrap:anywhere]">
              <Segments segments={block.segments} />
            </p>
          );
        }
        return null;
      })}
    </div>
  );
}

export function PublicDocument({ document }: { document: Document }) {
  const [title, ...rest] = place(document.blocks);
  return (
    <article className="flex flex-col gap-5">
      <Blocks placed={title ? [title] : []} />
      {document.outline.length > 0 && (
        <nav aria-label="En esta página" className="rounded-xl border border-border bg-card p-4 print:hidden">
          <p className="text-sm font-medium">En esta página</p>
          <ol className="mt-2 flex flex-col gap-1.5 text-[15px] leading-5">
            {document.outline.map((entry) => (
              <li key={entry.id} data-level={entry.level} className={cn(entry.level === 3 && 'pl-4')}>
                <a href={`#${entry.id}`} className="text-primary underline-offset-2 hover:underline focus-visible:underline">
                  {entry.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <Blocks placed={rest} />
    </article>
  );
}
