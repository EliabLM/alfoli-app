import * as React from 'react';
import { cn } from '@/lib/utils';
import { fieldClassName } from './input';

/** The native select (best on a phone), dressed like `<Input>`. */
export function Select({ className, ...props }: React.ComponentProps<'select'>) {
  return <select data-slot="select" className={cn(fieldClassName, className)} {...props} />;
}
