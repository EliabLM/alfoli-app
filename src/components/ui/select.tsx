import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fieldClassName } from './input';

function keepOnReset(list: HTMLSelectElement | null, value: React.ComponentProps<'select'>['value']) {
  if (!list || value === undefined) return;
  for (const option of list.options) option.defaultSelected = option.value === value;
}

export function Select({ className, value, ...props }: Omit<React.ComponentProps<'select'>, 'ref'>) {
  return (
    <select
      ref={(list) => keepOnReset(list, value)}
      data-slot="select"
      className={cn(fieldClassName, className)}
      value={value}
      {...props}
    />
  );
}

export function PillSelect({ className, active, ...props }: React.ComponentProps<'select'> & { active?: boolean }) {
  return (
    <span className="relative inline-flex min-w-0">
      <select
        data-slot="pill-select"
        className={cn(
          'h-9 max-w-64 cursor-pointer appearance-none truncate rounded-full border border-input bg-card pr-8 pl-3 text-[13px] text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
          active && 'border-primary bg-accent font-semibold text-accent-foreground',
          className,
        )}
        {...props}
      />
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
    </span>
  );
}
