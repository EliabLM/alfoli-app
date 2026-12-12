'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

export function RetryButton({
  reset,
  ...props
}: { reset: () => void } & Omit<React.ComponentProps<typeof Button>, 'onClick' | 'disabled'>) {
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const retry = () => {
    if (!navigator.onLine) return;
    startRetry(() => {
      router.refresh();
      reset();
    });
  };

  return (
    <Button type="button" variant="outline" disabled={retrying} onClick={retry} {...props}>
      {retrying ? 'Reintentando…' : 'Intentar de nuevo'}
    </Button>
  );
}
