import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertTriangle, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

const toastVariants = cva(
  'fixed inset-x-4 bottom-[calc(10rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-start gap-2.5 rounded-lg px-3.5 py-3 text-sm leading-[1.45] shadow-[0_8px_24px_rgba(0,0,0,.2)] md:bottom-6',
  {
    variants: {
      variant: {
        default: 'bg-foreground text-primary-foreground',
        warning: 'border border-warning/30 bg-warning-soft text-warning',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

/**
 * What just happened, as the Design's toast: dark when all went well, amber
 * when it was saved with warnings. It stays until it is closed.
 */
export function Toast({
  className,
  variant = 'default',
  onClose,
  children,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof toastVariants> & { onClose: () => void }) {
  const Icon = variant === 'warning' ? AlertTriangle : Check;
  return (
    <div role="status" data-slot="toast" className={cn(toastVariants({ variant }), className)} {...props}>
      <Icon aria-hidden="true" className={cn('mt-0.5 size-[18px] shrink-0', variant === 'default' && 'text-accent')} />
      <div className="min-w-0 flex-1 self-center">{children}</div>
      <button
        type="button"
        onClick={onClose}
        className={cn('-my-1.5 h-8 shrink-0 rounded px-1 font-semibold', variant === 'default' ? 'text-accent' : 'text-warning underline')}
      >
        Cerrar
      </button>
    </div>
  );
}
