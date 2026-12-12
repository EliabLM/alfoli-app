'use client';

import { useCallback, useState } from 'react';
import type { Page } from '@/domain/pagination';
import { useReloadable } from './use-reloadable';

export type Paged<T> = { page: Page<T>; query: string; revision: number };

export type PagesRequest = { query: string; after?: string; size?: number; showing?: string };

export type MoreStatus = 'idle' | 'loading' | 'failed';

export function usePages<T, P extends Paged<T>>(initial: P, load: (request: PagesRequest) => Promise<P>, query: string) {
  const { data: first, status, reload, retry } = useReloadable(initial, useCallback(() => load({ query }), [load, query]));
  const [longer, setLonger] = useState<{ first: P; data: P }>();
  const [asking, setAsking] = useState<{ under: P; status: MoreStatus }>();
  const data = longer?.first === first ? longer.data : first;

  const more = () => {
    const after = data.page.nextCursor;
    if (!after) return;
    setAsking({ under: data, status: 'loading' });
    load({ query, after }).then(
      (next) => setLonger({ first, data: { ...next, page: { ...next.page, rows: [...data.page.rows, ...next.page.rows] } } }),
      () => setAsking({ under: data, status: 'failed' }),
    );
  };

  return {
    data,
    status,
    retry,
    reload: (_showing?: string) => reload(),
    more,
    moreStatus: asking?.under === data ? asking.status : 'idle',
  };
}
