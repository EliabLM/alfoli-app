import * as React from 'react';
import { cn } from '@/lib/utils';

/** The Design's two-option switch (Ingreso | Gasto, Efectivo | Transferencia): a muted track with the chosen option raised. */
export function Segmented({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="segmented" className={cn('grid grid-cols-2 gap-1 rounded-xl bg-muted p-1', className)} {...props} />;
}

/** One option of `<Segmented>`, for a button or for the label of a hidden radio. */
export function segmentedItemClassName(active: boolean) {
  return cn(
    'relative flex h-11 cursor-pointer items-center justify-center rounded-[9px] text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/40',
    active ? 'bg-card font-semibold text-foreground shadow-[0_0_0_1px_var(--border)]' : 'font-medium text-muted-foreground',
  );
}

/** A choice chip (the fund of a movement), for the label of a hidden radio. */
export function chipClassName(active: boolean, invalid = false) {
  return cn(
    'relative flex min-h-11 cursor-pointer items-center rounded-full border px-3.5 text-[15px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/40',
    active
      ? 'border-[1.5px] border-primary bg-accent font-semibold text-accent-foreground'
      : cn('bg-card font-medium', invalid ? 'border-destructive' : 'border-input'),
  );
}
