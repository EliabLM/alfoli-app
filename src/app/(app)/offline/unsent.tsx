'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { Entry } from '@/domain/ledger';
import type { Unsent, UnsentAnswer } from '@/domain/unsent';
import type { StoredUnsent } from './unsent-store';

export type Sending = { done: number; total: number };

type Send = (item: Unsent) => Promise<UnsentAnswer>;

type UnsentWork = {
  items: StoredUnsent[];
  sending: Sending | null;
  record: (item: Unsent, entry: Entry) => Promise<void>;
};

const UnsentContext = createContext<UnsentWork>({ items: [], sending: null, record: async () => undefined });

export function UnsentProvider({ send, children }: { send?: Send; children: ReactNode }) {
  void send;
  return <UnsentContext.Provider value={{ items: [], sending: null, record: async () => undefined }}>{children}</UnsentContext.Provider>;
}

export function useUnsent(): UnsentWork {
  return useContext(UnsentContext);
}
