'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';

const EVERY = 60 * 60 * 1000;

export function SessionRenewal() {
  const pathname = usePathname();
  const asking = useRef(false);
  const answeredAt = useRef(-Infinity);

  const renew = useCallback(async () => {
    if (asking.current || document.visibilityState === 'hidden' || Date.now() - answeredAt.current < EVERY) return;
    asking.current = true;
    try {
      const answer = await fetch('/api/auth/renew-session', { method: 'POST' });
      if (answer.ok) answeredAt.current = Date.now();
    } catch {
      return;
    } finally {
      asking.current = false;
    }
  }, []);

  useEffect(() => {
    void renew();
  }, [renew, pathname]);

  useEffect(() => {
    const onUse = () => void renew();
    document.addEventListener('visibilitychange', onUse);
    window.addEventListener('online', onUse);
    return () => {
      document.removeEventListener('visibilitychange', onUse);
      window.removeEventListener('online', onUse);
    };
  }, [renew]);

  return null;
}
