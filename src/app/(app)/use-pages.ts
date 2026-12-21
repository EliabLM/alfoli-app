'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { PAGE_SIZE, type Page, type Saved } from '@/domain/pagination';
import { useReloadable } from './use-reloadable';

export type Paged<T> = { page: Page<T>; saved?: Saved<T>; query: string; revision: number };

export type PagesRequest = { query: string; after?: string; size?: number; showing?: string };

export type MoreStatus = 'idle' | 'loading' | 'failed';

export function usePages<T, P extends Paged<T>>(initial: P, load: (request: PagesRequest) => Promise<P>, query: string) {
  const wanted = useRef<PagesRequest>({ query: initial.query });
  const { data: first, status, reload, retry } = useReloadable(initial, useCallback(() => load(wanted.current), [load]));
  const [longer, setLonger] = useState<{ first: P; data: P }>();
  const [asking, setAsking] = useState<{ under: P; status: MoreStatus }>();
  const data = longer?.first === first ? longer.data : first;

  const ask = useCallback(
    (request: PagesRequest) => {
      wanted.current = request;
      reload();
    },
    [reload],
  );

  useEffect(() => {
    wanted.current = { query: initial.query };
  }, [initial]);

  useEffect(() => {
    if (query !== wanted.current.query) ask({ query });
  }, [initial, query, ask]);

  const more = () => {
    const { rows, nextCursor: after } = data.page;
    if (!after) return;
    const before = wanted.current;
    const unlessLate = (then: () => void) => {
      if (wanted.current === before) then();
    };
    setAsking({ under: data, status: 'loading' });
    load({ query, after }).then(
      (next) =>
        unlessLate(() => {
          const { showing } = before;
          if (next.revision !== data.revision) ask({ query, size: rows.length + PAGE_SIZE, ...(showing && { showing }) });
          else setLonger({ first, data: { ...next, saved: data.saved, page: { ...next.page, rows: [...rows, ...next.page.rows] } } });
        }),
      () => unlessLate(() => setAsking({ under: data, status: 'failed' })),
    );
  };

  return {
    data,
    filtering: data.query !== query,
    status,
    retry,
    reload: (showing?: string) => ask({ query, size: data.page.rows.length, ...(showing && { showing }) }),
    more,
    moreStatus: asking?.under === data ? asking.status : 'idle',
  };
}
