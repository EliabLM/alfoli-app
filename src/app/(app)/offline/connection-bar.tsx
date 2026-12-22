'use client';

import { CloudOff } from 'lucide-react';
import { useNeedsConnection } from './offline-mode';

export function ConnectionBar() {
  const offline = useNeedsConnection();
  if (!offline) return null;
  return (
    <div
      role="status"
      className="sticky top-0 z-40 flex items-center gap-2.5 border-b border-warning/25 bg-warning-soft px-4 py-2.5 text-sm font-semibold text-warning md:px-8 print:hidden"
    >
      <CloudOff aria-hidden="true" className="size-[18px] flex-none" />
      Sin conexión
    </div>
  );
}
