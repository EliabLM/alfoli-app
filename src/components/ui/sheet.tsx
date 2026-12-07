'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * "Registrar movimiento" of the Design: the whole screen on a phone, a panel
 * on the right from `md` up. Its header carries the title and the close
 * button; the body scrolls and the footer stays in sight.
 */
export const Sheet = DialogPrimitive.Root;

export function SheetContent({ className, children, ...props }: React.ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/35 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <DialogPrimitive.Content
        data-slot="sheet-content"
        className={cn(
          'fixed inset-0 z-50 flex flex-col bg-card text-card-foreground outline-none md:left-auto md:w-[440px] md:max-w-full md:shadow-[0_12px_32px_rgba(28,26,23,.16)]',
          className,
        )}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function SheetHeader({
  className,
  children,
  closeLabel = 'Cerrar sin guardar',
  ...props
}: React.ComponentProps<'header'> & { closeLabel?: string }) {
  return (
    <header
      data-slot="sheet-header"
      className={cn('flex items-center gap-2 border-b border-border py-2 pr-2 pl-1 md:flex-row-reverse md:justify-between md:py-4 md:pl-6', className)}
      {...props}
    >
      <DialogPrimitive.Close
        aria-label={closeLabel}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/40"
      >
        <X aria-hidden="true" className="size-[22px]" />
      </DialogPrimitive.Close>
      {children}
    </header>
  );
}

export function SheetTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn('flex-1 font-serif text-[22px] font-semibold', className)} {...props} />;
}

export function SheetDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn('sr-only', className)} {...props} />;
}

export const SheetClose = DialogPrimitive.Close;
