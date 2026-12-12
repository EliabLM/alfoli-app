'use client';

import { useCallback } from 'react';
import type { Page } from '@/domain/pagination';
import { useReloadable } from './use-reloadable';

export type Paged<T> = { page: Page<T>; query: string; revision: number };

export type PagesRequest = { query: string; after?: string; size?: number; showing?: string };

export type MoreStatus = 'idle' | 'loading' | 'failed';

export function usePages<T, P extends Paged<T>>(initial: P, load: (request: PagesRequest) => Promise<P>, query: string) {
  const { data, status, reload, retry } = useReloadable(initial, useCallback(() => load({ query }), [load, query]));
  return { data, status, retry, reload: (_showing?: string) => reload(), more: () => {}, moreStatus: 'idle' as MoreStatus };
}
