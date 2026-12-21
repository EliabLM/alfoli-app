'use client';

import type { ReactNode } from 'react';

export function OfflineModeProvider({ children }: { enabled: boolean; children: ReactNode }) {
  return children;
}

export function useNeedsConnection(): boolean {
  return false;
}
