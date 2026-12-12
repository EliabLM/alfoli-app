'use client';

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertTriangle, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

const toastVariants = cva(
  'fixed inset-x-4 bottom-[calc(10rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-start gap-2.5 rounded-lg px-3.5 py-3 text-sm leading-[1.45] shadow-[var(--shadow)] md:bottom-6',
  {
    variants: {
      variant: {
        default: 'bg-foreground text-background',
        warning: 'border border-warning/30 bg-warning-soft text-warning',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export function Toast({
  className,
  variant = 'default',
  onClose,
  children,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof toastVariants> & { onClose?: () => void }) {
  const Icon = variant === 'warning' ? AlertTriangle : Check;
  return (
    <div role="status" data-slot="toast" className={cn(toastVariants({ variant }), className)} {...props}>
      <Icon aria-hidden="true" className={cn('mt-0.5 size-[18px] shrink-0', variant === 'default' && 'text-accent')} />
      <div className="min-w-0 flex-1 self-center">{children}</div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className={cn('-my-1.5 h-8 shrink-0 rounded px-1 font-semibold', variant === 'default' ? 'text-accent' : 'text-warning underline')}
        >
          Cerrar
        </button>
      )}
    </div>
  );
}

const BRIEF_MS = 3000;

export function SavedToast({ onDone, children }: { onDone: () => void; children: React.ReactNode }) {
  const done = React.useRef(onDone);
  React.useEffect(() => {
    done.current = onDone;
  });
  React.useEffect(() => {
    const timer = setTimeout(() => done.current(), BRIEF_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Toast className="pointer-events-none bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:top-6 md:right-8 md:bottom-auto md:left-auto md:mx-0">
      {children}
    </Toast>
  );
}
