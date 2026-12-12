'use client';

import { startTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

export function RetryButton({ reset, ...props }: { reset: () => void } & Omit<React.ComponentProps<typeof Button>, 'onClick'>) {
  const router = useRouter();
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });

  return (
    <Button type="button" variant="outline" onClick={retry} {...props}>
      Intentar de nuevo
    </Button>
  );
}
