import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function UnsentChip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border border-dashed border-warning/70 bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning', className)}>
      {children}
    </span>
  );
}
