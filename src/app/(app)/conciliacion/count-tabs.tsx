'use client';

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { cn } from '@/lib/utils';

// On a phone the count shows one part at a time, as the Design (spec 128). Every
// part stays mounted, so what was typed is not lost. From md up there are no
// tabs: all of them show at once.

const PARTS = [
  ['envelopes', 'Sobres'],
  ['offerings', 'Ofrendas'],
  ['transfers', 'Transferencias'],
  ['counted', 'Efectivo contado'],
  ['summary', 'Resumen'],
] as const;

export type CountPart = (typeof PARTS)[number][0];

export function useCountTabs() {
  const id = useId();
  const [selected, setSelected] = useState<CountPart>('envelopes');
  /** Where the count starts: a part chosen from further down is shown from there. */
  const start = useRef<HTMLDivElement>(null);

  function select(part: CountPart) {
    // Rendered before scrolling: the height of the page changes with the part.
    flushSync(() => setSelected(part));
    document.getElementById(`${id}-${part}-tab`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (start.current && start.current.getBoundingClientRect().top < 0) start.current.scrollIntoView({ block: 'start' });
  }

  /** The attributes of the box of one part. */
  const panel = (part: CountPart) => ({
    id: `${id}-${part}`,
    role: 'tabpanel',
    'aria-labelledby': `${id}-${part}-tab`,
    className: cn(part !== selected && 'max-md:hidden'),
  });

  return { id, selected, select, panel, start };
}

/** The bar that stays at the top of a phone: the tabs and, below them, `children`. */
export function CountTabs({ tabs, children }: { tabs: ReturnType<typeof useCountTabs>; children?: ReactNode }) {
  const { id, selected, select } = tabs;

  /** The arrows, Home and End move between the tabs, as in any list of tabs. */
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const at = PARTS.findIndex(([part]) => part === selected);
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: PARTS.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const [part] = PARTS[(to + PARTS.length) % PARTS.length];
    select(part);
    document.getElementById(`${id}-${part}-tab`)?.focus();
  }

  return (
    <div data-testid="count-bar" className="sticky top-0 z-20 -mx-4 space-y-2 border-b border-border bg-card px-4 pt-1 pb-2.5 sm:-mx-5 sm:px-5 md:hidden">
      <div role="tablist" aria-label="Partes del conteo" onKeyDown={onKeyDown} className="flex gap-2 overflow-x-auto p-1 [scrollbar-width:none]">
        {PARTS.map(([part, label]) => (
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
