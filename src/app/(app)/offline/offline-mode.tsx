'use client';

import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';

const OfflineMode = createContext<{ enabled: boolean; owner?: string; appVersion?: string }>({ enabled: false });

export function OfflineModeProvider({ enabled, owner, appVersion, children }: { enabled: boolean; owner?: string; appVersion?: string; children: ReactNode }) {
  return <OfflineMode.Provider value={{ enabled, owner, appVersion }}>{children}</OfflineMode.Provider>;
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
  return useContext(OfflineMode).enabled;
}

export function useCopyOwner(): string | undefined {
  const { enabled, owner } = useContext(OfflineMode);
  return enabled ? owner : undefined;
}

export function useNeedsConnection(): boolean {
  const enabled = useOfflineMode();
  const online = useOnline();
  return enabled && !online;
}

export function useAppVersion(): string {
  return useContext(OfflineMode).appVersion ?? 'desconocida';
}
