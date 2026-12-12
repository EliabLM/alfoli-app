'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import type { DraftLine } from './draft-line';

export type UnsavedChange = { at: number; lines: DraftLine[]; error: string; known: readonly string[] };

function createStore() {
  const changes = new Map<string, UnsavedChange>();
  let last = 0;
  let mounted = true;
  const warn = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = true;
  };
  const sync = () => {
    if (mounted && changes.size) window.addEventListener('beforeunload', warn);
    else window.removeEventListener('beforeunload', warn);
  };
  return {
    next: () => ++last,
    get: (reconciliationId: string) => changes.get(reconciliationId),
    keep(reconciliationId: string, change: UnsavedChange) {
      if ((changes.get(reconciliationId)?.at ?? 0) > change.at) return;
      changes.set(reconciliationId, change);
      sync();
    },
    drop(reconciliationId: string, at: number) {
      if ((changes.get(reconciliationId)?.at ?? 0) > at) return;
      changes.delete(reconciliationId);
      sync();
    },
    mount() {
      mounted = true;
      sync();
      return () => {
        mounted = false;
        sync();
      };
    },
  };
}

export type UnsavedStore = ReturnType<typeof createStore>;

const UnsavedDistribution = createContext<UnsavedStore | null>(null);

export function UnsavedDistributionProvider({ children }: { children: React.ReactNode }) {
  const [store] = useState(createStore);
  useEffect(() => store.mount(), [store]);
  return <UnsavedDistribution.Provider value={store}>{children}</UnsavedDistribution.Provider>;
}

export const useUnsavedStore = () => useContext(UnsavedDistribution);

export function LostDistributionNotice(_: { openId: string | null; confirmed: boolean }) {
  return null;
}
