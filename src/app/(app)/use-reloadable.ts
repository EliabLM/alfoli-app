'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type LoadStatus = 'ready' | 'failed' | 'retrying';

export type Reloading = { status: LoadStatus; retry: () => void };

export function useReloadable<T>(initial: T, load: () => Promise<T>) {
  const [data, setData] = useState(initial);
  const [status, setStatus] = useState<LoadStatus>('ready');
  const last = useRef(0);

  useEffect(() => {
    last.current += 1;
    setData(initial);
    setStatus('ready');
  }, [initial]);

  const reload = useCallback(() => {
    const request = ++last.current;
    load().then(
      (next) => {
        if (request !== last.current) return;
        setData(next);
        setStatus('ready');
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

  return { data, status, confirmed: false, reload, retry };
}
