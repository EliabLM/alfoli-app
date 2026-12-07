import * as React from 'react';
import { cn } from '@/lib/utils';

/** Field classes, shared by `<Input>` and the native selects: 44 px tall, 16 px text (no zoom on iOS). */
export const fieldClassName =
  'block h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-base text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive';

export function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return <input type={type} data-slot="input" className={cn(fieldClassName, className)} {...props} />;
}
