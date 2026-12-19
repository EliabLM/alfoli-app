import { Fragment } from 'react';
import type { LegalBlock, Segment } from '@/domain/legal-texts';
import { cn } from '@/lib/utils';

export function Segments({ segments }: { segments: Segment[] }) {
  return (
    <>
      {segments.map((segment, index) => {
        const className = cn(
          segment.bold && 'font-semibold',
          segment.kind === 'church' && 'font-medium text-primary',
          segment.kind === 'gap' && 'rounded bg-warning-soft px-1 text-warning',
          segment.kind === 'blank' && 'text-muted-foreground italic',
          segment.href && 'break-words underline underline-offset-2',
        );
        if (segment.href) {
          return (
            <a key={index} href={segment.href} data-field={segment.kind} className={className}>
              {segment.text}
            </a>
          );
        }
        if (segment.bold) return <strong key={index} className={className}>{segment.text}</strong>;
        if (!segment.kind) return <Fragment key={index}>{segment.text}</Fragment>;
        return (
          <span key={index} data-field={segment.kind} className={className}>
            {segment.text}
          </span>
        );
      })}
    </>
  );
}

const HEADINGS = {
  1: 'mt-2 font-serif text-2xl leading-8 font-semibold',
  2: 'mt-5 text-xl leading-[26px] font-semibold',
  3: 'mt-4 text-base leading-6 font-semibold',
} as const;

export function LegalBlocks({ blocks }: { blocks: LegalBlock[] }) {
  return (
    <div className="space-y-3 text-[15px] leading-6">
      {blocks.map((block, index) => {
        if (block.kind === 'heading') {
          const Tag = block.level === 1 ? 'h3' : 'h4';
          return (
            <Tag key={index} className={HEADINGS[block.level]}>
              <Segments segments={block.segments} />
            </Tag>
          );
        }
        if (block.kind === 'list') {
          const List = block.ordered ? 'ol' : 'ul';
          return (
            <List key={index} className={cn('space-y-1.5 pl-5', block.ordered ? 'list-decimal' : 'list-disc')}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>
                  <Segments segments={item} />
                </li>
              ))}
            </List>
          );
        }
        return (
          <p key={index}>
            <Segments segments={block.segments} />
          </p>
        );
      })}
    </div>
  );
}
