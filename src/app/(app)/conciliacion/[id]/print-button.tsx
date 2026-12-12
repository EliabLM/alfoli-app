'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function PrintButton() {
  return (
    <Button type="button" variant="outline" className="w-full" onClick={() => window.print()}>
      <Printer aria-hidden="true" />
      Imprimir / guardar PDF
    </Button>
  );
}
