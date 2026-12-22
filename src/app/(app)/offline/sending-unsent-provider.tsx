'use client';

import type { ReactNode } from 'react';
import { sendUnsent } from './send-unsent';
import { UnsentProvider } from './unsent';

export function SendingUnsentProvider({ children }: { children: ReactNode }) {
  return <UnsentProvider send={sendUnsent}>{children}</UnsentProvider>;
}
