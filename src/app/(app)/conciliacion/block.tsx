'use client';

import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** One part of the reconciliation, with its title and what it is for. */
export function Block({
  title,
  hint,
  children,
  className,
  anchor,
}: {
  title: string;
  hint: string;
  children: ReactNode;
  className?: string;
  /** The id a link to this part goes to, as a step of the reconciliation. */
  anchor?: string;
}) {
  const id = useId();
  return (
    <section id={anchor} aria-labelledby={id} className={cn('scroll-mt-4 space-y-3 border-t border-border pt-4', className)}>
      <div>
        <h3 id={id} className="text-base font-semibold">
          {title}
        </h3>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      {children}
    </section>
  );
}
