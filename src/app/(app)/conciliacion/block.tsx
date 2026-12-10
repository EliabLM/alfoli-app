'use client';

import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** One part of the reconciliation, with its title and what it is for. */
export function Block({ title, hint, children, className }: { title: string; hint: string; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn('space-y-3 border-t border-border pt-4', className)}>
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
