'use client';

import { Share } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

const IPHONE_STEPS = [
  <>
    Toque Compartir <Share aria-hidden="true" className="inline size-4 align-text-bottom" /> abajo.
  </>,
  <>Elija «Agregar a inicio».</>,
  <>Abra Alfolí desde el ícono nuevo.</>,
];

export function InstallSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <div className="flex flex-col gap-1">
          <DialogTitle>Instalar Alfolí</DialogTitle>
          <DialogDescription className="text-[15px] leading-[22px] text-foreground">
            Instalada, Alfolí abre sin señal y lo sin enviar no se pierde.
          </DialogDescription>
        </div>
        <section className="flex flex-col gap-1">
          <h3 className="text-sm font-bold">En Android o en el computador</h3>
          <p className="text-[15px] leading-[22px]">
            Toque «Instalar» cuando el navegador lo ofrezca, o abra el menú del navegador y elija «Instalar app».
          </p>
        </section>
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-bold">En iPhone, con Safari</h3>
          <ol className="flex flex-col gap-2">
            {IPHONE_STEPS.map((step, index) => (
              <li key={index} className="flex items-center gap-3 text-[15px] leading-[22px]">
                <span aria-hidden="true" className="flex size-7 flex-none items-center justify-center rounded-full bg-primary/10 text-[13px] font-bold text-primary">
                  {index + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>
        <DialogClose asChild>
          <Button size="lg" className="w-full">
            Entendido
          </Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
