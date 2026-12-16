'use client';

import { startTransition, useCallback, useRef, useState } from 'react';

type Work = () => Promise<void>;

export function useWaiting(): [boolean, (work: Work) => void] {
  const [waiting, setWaiting] = useState(false);
  const [thrown, setThrown] = useState<{ error: unknown }>();
  const busy = useRef(false);
  if (thrown) throw thrown.error;

  const run = useCallback((work: Work) => {
    if (busy.current) return;
    busy.current = true;
    queueMicrotask(async () => {
      setWaiting(true);
      try {
        await work();
      } catch (error) {
        startTransition(() => setThrown({ error }));
      } finally {
        busy.current = false;
        setWaiting(false);
      }
    });
  }, []);

  return [waiting, run];
}
