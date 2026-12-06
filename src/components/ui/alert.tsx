import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertTriangle, CircleAlert, Info } from 'lucide-react';
import { cn } from '@/lib/utils';

const alertVariants = cva('flex gap-2.5 rounded-lg border px-3.5 py-3 text-sm leading-[1.45]', {
  variants: {
    variant: {
      warning: 'border-[#e9c46a] bg-warning-soft text-warning',
      destructive: 'border-[#f3b8b2] bg-destructive-soft text-destructive',
      info: 'border-[#b5c9ee] bg-info-soft text-info',
    },
  },
  defaultVariants: { variant: 'info' },
});

const ICONS = { warning: AlertTriangle, destructive: CircleAlert, info: Info } as const;

export function Alert({ className, variant = 'info', children, ...props }: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  const Icon = ICONS[variant ?? 'info'];
  return (
    <div data-slot="alert" className={cn(alertVariants({ variant }), className)} {...props}>
      <Icon aria-hidden="true" className="mt-px size-[18px] shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
