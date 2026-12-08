'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type LoadStatus = 'ready' | 'failed' | 'retrying';

/** What a screen needs to say that its figures did not load, and to ask again. */
export type Reloading = { status: LoadStatus; retry: () => void };

/**
 * The figures of a screen as its own state: they start with what came with the
 * page and `reload` asks the server again. When that fails, `status` says so,
 * so the screen does not show the old ones as current. Only the last request
 * counts, whatever the order of the answers.
 */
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

  return { data, status, reload, retry };
}
