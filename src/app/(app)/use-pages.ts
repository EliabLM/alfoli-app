'use client';

import { useCallback, useRef, useState } from 'react';
import { PAGE_SIZE, type Page } from '@/domain/pagination';
import { useReloadable } from './use-reloadable';

export type Paged<T> = { page: Page<T>; query: string; revision: number };

export type PagesRequest = { query: string; after?: string; size?: number; showing?: string };

export type MoreStatus = 'idle' | 'loading' | 'failed';

export function usePages<T, P extends Paged<T>>(initial: P, load: (request: PagesRequest) => Promise<P>, query: string) {
  const wanted = useRef<PagesRequest>({ query });
  const { data: first, status, reload, retry } = useReloadable(initial, useCallback(() => load(wanted.current), [load]));
  const [longer, setLonger] = useState<{ first: P; data: P }>();
  const [asking, setAsking] = useState<{ under: P; status: MoreStatus }>();
  const data = longer?.first === first ? longer.data : first;

  const ask = (request: PagesRequest) => {
    wanted.current = request;
    reload();
  };

  const more = () => {
    const { rows, nextCursor: after } = data.page;
    if (!after) return;
    setAsking({ under: data, status: 'loading' });
    load({ query, after }).then(
      (next) => {
        if (next.revision !== data.revision) ask({ query, size: rows.length + PAGE_SIZE });
        else setLonger({ first, data: { ...next, page: { ...next.page, rows: [...rows, ...next.page.rows] } } });
      },
      () => setAsking({ under: data, status: 'failed' }),
    );
  };

  return {
    data,
    filtering: false,
    status,
    retry,
    reload: (showing?: string) => ask({ query, size: data.page.rows.length, ...(showing && { showing }) }),
    more,
    moreStatus: asking?.under === data ? asking.status : 'idle',
  };
}
