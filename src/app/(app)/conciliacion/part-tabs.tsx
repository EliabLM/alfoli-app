'use client';

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { cn } from '@/lib/utils';

// On a phone the count shows one part at a time, as the Design (specs 128 and
// 155), and so does the opening reconciliation. Every part stays mounted, so
// what was typed is not lost. From md up there are no tabs: all of them show at
// once.

type Parts = readonly (readonly [string, string])[];

export const COUNT_PARTS = [
  ['envelopes', 'Sobres'],
  ['offerings', 'Ofrendas'],
  ['transfers', 'Transferencias'],
  ['money', 'Plata real'],
  ['counted', 'Efectivo contado'],
  ['summary', 'Resumen'],
] as const;

export const OPENING_PARTS = [
  ['opening', 'Saldos iniciales'],
  ['money', 'Plata real'],
] as const;

/** On a phone a part starts right under the bar of the tabs, which already draws the line. */
export const TAB_BLOCK = 'max-md:border-t-0 max-md:pt-0';

export function usePartTabs<P extends Parts>(parts: P) {
  type Part = P[number][0];
  const id = useId();
  const [selected, setSelected] = useState<Part>(parts[0][0]);
  /** Where the parts start: a part chosen from further down is shown from there. */
  const start = useRef<HTMLDivElement>(null);

  function select(part: Part) {
    // Rendered before scrolling: the height of the page changes with the part.
    flushSync(() => setSelected(part));
    document.getElementById(`${id}-${part}-tab`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (start.current && start.current.getBoundingClientRect().top < 0) start.current.scrollIntoView({ block: 'start' });
  }

  /** The attributes of the box of one part. */
  const panel = (part: Part) => ({
    id: `${id}-${part}`,
    role: 'tabpanel',
    'aria-labelledby': `${id}-${part}-tab`,
    className: cn(part !== selected && 'max-md:hidden'),
  });

  return { id, parts, selected, select, panel, start };
}

/** The bar that stays at the top of a phone: the tabs and, below them, `children`. */
export function PartTabs<P extends Parts>({
  tabs,
  label: listLabel,
  children,
}: {
  tabs: ReturnType<typeof usePartTabs<P>>;
  label: string;
  children?: ReactNode;
}) {
  const { id, parts, selected, select } = tabs;

  /** The arrows, Home and End move between the tabs, as in any list of tabs. */
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const at = parts.findIndex(([part]) => part === selected);
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: parts.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const [part] = parts[(to + parts.length) % parts.length];
    select(part);
    document.getElementById(`${id}-${part}-tab`)?.focus();
  }

  return (
    <div data-testid="count-bar" className="sticky top-0 z-20 -mx-4 space-y-2 border-b border-border bg-card px-4 pt-1 pb-2.5 sm:-mx-5 sm:px-5 md:hidden">
      <div role="tablist" aria-label={listLabel} onKeyDown={onKeyDown} className="flex gap-2 overflow-x-auto p-1 [scrollbar-width:none]">
        {parts.map(([part, label]) => (
          <button
            key={part}
            id={`${id}-${part}-tab`}
            type="button"
            role="tab"
            aria-selected={part === selected}
            aria-controls={`${id}-${part}`}
            tabIndex={part === selected ? 0 : -1}
            onClick={() => select(part)}
            className={cn(
              'h-11 flex-none cursor-pointer rounded-full border px-3.5 text-sm',
              part === selected ? 'border-primary bg-accent font-semibold text-accent-foreground' : 'border-input bg-card font-medium',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}
