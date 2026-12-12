'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

export function RetryButton({
  reset,
  ...props
}: { reset: () => void } & Omit<React.ComponentProps<typeof Button>, 'onClick' | 'disabled'>) {
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const back = () => setOffline(false);
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);
  const retry = () => {
    setOffline(!navigator.onLine);
    if (!navigator.onLine) return;
    startRetry(() => {
      router.refresh();
      reset();
    });
  };

  return (
    <>
      <Button type="button" variant="outline" disabled={retrying} onClick={retry} {...props}>
        {retrying ? 'Reintentando…' : 'Intentar de nuevo'}
      </Button>
      <p role="status" className={offline ? 'text-[15px] text-muted-foreground' : 'sr-only'}>
        {offline && 'Sigue sin conexión. Revise el internet e intente de nuevo.'}
      </p>
    </>
  );
}
