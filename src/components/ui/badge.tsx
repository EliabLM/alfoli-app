import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const badgeVariants = cva('inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold', {
  variants: {
    variant: {
      pending: 'bg-warning-soft text-warning',
      reconciled: 'bg-accent text-accent-foreground',
      restricted: 'bg-secondary text-muted-foreground',
      negative: 'bg-destructive-soft text-destructive',
      info: 'bg-info-soft text-info',
    },
  },
  defaultVariants: { variant: 'restricted' },
});

export function Badge({ className, variant, ...props }: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}
