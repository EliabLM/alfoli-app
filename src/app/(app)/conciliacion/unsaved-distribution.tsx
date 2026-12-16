'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import type { DraftLine } from './draft-line';

export type UnsavedChange = { at: number; lines: DraftLine[]; error: string; known: readonly string[] };

function createStore() {
  const changes = new Map<string, UnsavedChange>();
  const deleting = new Set<string>();
  const deleted = new Set<string>();
  const listeners = new Set<() => void>();
  let last = 0;
  let mounted = true;
  const warn = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = true;
  };
  const sync = () => {
    for (const listener of listeners) listener();
    if (mounted && changes.size) window.addEventListener('beforeunload', warn);
    else window.removeEventListener('beforeunload', warn);
  };
  return {
    next: () => ++last,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get: (reconciliationId: string) => changes.get(reconciliationId),
    deleting(reconciliationId: string) {
      deleting.add(reconciliationId);
    },
    notDeleted(reconciliationId: string) {
      deleting.delete(reconciliationId);
    },
    deleted(reconciliationId: string) {
      deleted.add(reconciliationId);
      changes.delete(reconciliationId);
      sync();
    },
    keep(reconciliationId: string, change: UnsavedChange) {
      if (deleted.has(reconciliationId)) return;
      if ((changes.get(reconciliationId)?.at ?? 0) > change.at) return;
      changes.set(reconciliationId, change);
      sync();
    },
    drop(reconciliationId: string, at: number) {
      if ((changes.get(reconciliationId)?.at ?? 0) > at) return;
      changes.delete(reconciliationId);
      sync();
    },
    dropAllBut(reconciliationId: string | null) {
      const gone = [...changes.keys()].filter((id) => id !== reconciliationId);
      for (const id of gone) changes.delete(id);
      sync();
      return gone.some((id) => !deleting.has(id));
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

export function UnsavedDistributionProvider({ children, owner }: { children: React.ReactNode; owner: string }) {
  return <OwnedStore key={owner}>{children}</OwnedStore>;
}

function OwnedStore({ children }: { children: React.ReactNode }) {
  const [store] = useState(createStore);
  useEffect(() => store.mount(), [store]);
  return <UnsavedDistribution.Provider value={store}>{children}</UnsavedDistribution.Provider>;
}

export const useUnsavedStore = () => useContext(UnsavedDistribution);

export function LostDistributionNotice({ openId, confirmed }: { openId: string | null; confirmed: boolean }) {
  const store = useUnsavedStore();
  const [lost, setLost] = useState(false);
  useEffect(() => {
    if (confirmed && store?.dropAllBut(openId)) setLost(true);
  }, [store, openId, confirmed]);
  if (!lost) return null;
  return (
    <Alert variant="warning" role="status" className="mt-4">
      Quedó un cambio del reparto sin confirmar y esa conciliación ya se cerró o se borró. Si se cerró, revise el acta.
    </Alert>
  );
}
