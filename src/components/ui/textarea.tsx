import * as React from 'react';
import { cn } from '@/lib/utils';
import { fieldClassName } from './input';

export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea data-slot="textarea" className={cn(fieldClassName, 'h-auto min-h-20 py-2.5 leading-[1.45]', className)} {...props} />;
}
