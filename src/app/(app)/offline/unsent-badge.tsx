'use client';

import { unsentCounts } from '@/domain/unsent';
import { cn } from '@/lib/utils';
import { useUnsent } from './unsent';

export function UnsentBadge({ className }: { className?: string }) {
  const { items } = useUnsent();
  const { total } = unsentCounts(items);
  if (total === 0) return null;
  return (
    <span
      role="img"
      aria-label={`${total} sin enviar`}
      className={cn('inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-warning px-1 text-[11px] leading-none font-bold text-card', className)}
    >
      {total}
    </span>
  );
}
