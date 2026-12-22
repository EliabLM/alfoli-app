'use client';

import { useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

const PHONE = '(max-width: 639px)';

function subscribe(change: () => void) {
  const query = window.matchMedia?.(PHONE);
  query?.addEventListener('change', change);
  return () => query?.removeEventListener('change', change);
}

function usePhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => Boolean(window.matchMedia?.(PHONE).matches),
    () => false,
  );
}

export function unsentLostText(count: number, device: string): string {
  return count === 1
    ? `Tiene 1 registro sin enviar. Si cierra sesión ahora, se borra de este ${device} y no llega al libro.`
    : `Tiene ${count} registros sin enviar. Si cierra sesión ahora, se borran de este ${device} y no llegan al libro.`;
}

export function SignOutNotice({ count, onKeep, onLeave }: { count: number | null; onKeep: () => void; onLeave: () => void }) {
  const phone = usePhone();

  return (
    <Dialog open={count !== null} onOpenChange={(open) => !open && onKeep()}>
      <DialogContent>
        <div className="flex flex-col gap-3">
          <DialogTitle>¿Cerrar sesión?</DialogTitle>
          <DialogDescription className="text-[15px] leading-[22px] text-foreground">{unsentLostText(count ?? 0, phone ? 'celular' : 'dispositivo')}</DialogDescription>
          <p className="text-[15px] leading-[22px]">Espere a tener conexión: se envían solos.</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <Button type="button" size="lg" className="order-2 w-full sm:order-none sm:w-auto" onClick={onKeep}>
            Seguir en Alfolí
          </Button>
          <Button type="button" variant="ghost" size="lg" className="order-1 text-destructive hover:bg-destructive-soft sm:order-none" onClick={onLeave}>
            Cerrar sesión y borrarlos
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
