'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type LoadStatus = 'ready' | 'failed' | 'retrying';

export type Reloading = { status: LoadStatus; retry: () => void; confirming?: boolean };

export function useReloadable<T>(initial: T, load: () => Promise<T>) {
  const [data, setData] = useState(initial);
  const [status, setStatus] = useState<LoadStatus>('ready');
  const last = useRef(0);
  const first = useRef(initial);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    last.current += 1;
    setData(initial);
    setStatus('ready');
    if (initial !== first.current) setConfirmed(true);
  }, [initial]);

  const reload = useCallback(() => {
    const request = ++last.current;
    load().then(
      (next) => {
        if (request !== last.current) return;
        setData(next);
        setStatus('ready');
        setConfirmed(true);
      },
      () => {
        if (request === last.current) setStatus('failed');
      },
    );
  }, [load]);

  const retry = useCallback(() => {
    setStatus('retrying');
    reload();
  }, [reload]);

  return { data, status, confirmed, reload, retry };
}
