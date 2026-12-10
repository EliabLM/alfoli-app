'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * «Imprimir / guardar PDF» (spec 175, ticket 180): the printing of the browser,
 * where the PDF is saved. Nothing is generated or sent by the server.
 */
export function PrintButton() {
  return (
    <Button type="button" variant="outline" className="w-full" onClick={() => window.print()}>
      <Printer aria-hidden="true" />
      Imprimir / guardar PDF
    </Button>
  );
}
