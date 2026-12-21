'use client';

import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';

const OfflineMode = createContext(false);

export function OfflineModeProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <OfflineMode.Provider value={enabled}>{children}</OfflineMode.Provider>;
}

function subscribe(change: () => void) {
  window.addEventListener('online', change);
  window.addEventListener('offline', change);
  return () => {
    window.removeEventListener('online', change);
    window.removeEventListener('offline', change);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

export function useOfflineMode(): boolean {
  return useContext(OfflineMode);
}

export function useNeedsConnection(): boolean {
  const enabled = useOfflineMode();
  const online = useOnline();
  return enabled && !online;
}
