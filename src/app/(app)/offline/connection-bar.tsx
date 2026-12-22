'use client';

import { CloudOff, LoaderCircle } from 'lucide-react';
import { useNeedsConnection, useOfflineMode } from './offline-mode';
import { useUnsent } from './unsent';

const unsentText = (count: number) => (count === 1 ? '1 sin enviar' : `${count} sin enviar`);

export function ConnectionBar() {
  const enabled = useOfflineMode();
  const offline = useNeedsConnection();
  const { items, sending } = useUnsent();
  if (offline) {
    return (
      <div
        role="status"
        className="sticky top-0 z-40 flex items-center gap-2.5 border-b border-warning/25 bg-warning-soft px-4 py-2.5 text-sm font-semibold text-warning md:px-8 print:hidden"
      >
        <CloudOff aria-hidden="true" className="size-[18px] flex-none" />
        {items.length > 0 ? `Sin conexión · ${unsentText(items.length)}` : 'Sin conexión'}
      </div>
    );
  }
  if (!enabled || !sending) return null;
  return (
    <div
      role="status"
      className="sticky top-0 z-40 flex items-center gap-2.5 border-b border-info/25 bg-info-soft px-4 py-2.5 text-sm font-semibold text-info md:px-8 print:hidden"
    >
      <LoaderCircle aria-hidden="true" className="size-[18px] flex-none animate-spin motion-reduce:animate-none" />
      {`Enviando… ${Math.min(sending.done + 1, sending.total)} de ${sending.total}`}
    </div>
  );
}
