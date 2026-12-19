'use client';

import { useState } from 'react';
import { Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Toast } from '@/components/ui/toast';
import { requestFile } from './file-request';
import { useWaiting } from './use-waiting';

type Outcome = { state: 'idle' } | { state: 'done'; name: string } | { state: 'error'; message: string };

export function ExcelExportCard({ fileName }: { fileName: string }) {
  const [outcome, setOutcome] = useState<Outcome>({ state: 'idle' });
  const [preparing, run] = useWaiting();

  const download = () =>
    run(async () => {
      setOutcome({ state: 'idle' });
      const result = await requestFile('/exportar', fileName);
      setOutcome(result.state === 'done' ? result : { state: 'error', message: result.message });
    });

  return (
    <Card asChild className="flex flex-col gap-2.5 px-4 py-3.5">
      <section aria-labelledby="excel-export-title">
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-accent text-accent-foreground">
            <FileSpreadsheet className="size-5" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 id="excel-export-title" className="font-sans text-base font-semibold">
              Copia de todo en Excel
            </h2>
            <p className="text-sm leading-5 text-muted-foreground [overflow-wrap:anywhere]">
              Un archivo con una hoja por tema: Libro, Miembros, Fondos, Ministerios, Rubros, Cuentas, Conciliaciones, Salidas y Bitácora. Se llama{' '}
              {fileName}.
            </p>
          </div>
        </div>
        {outcome.state === 'error' && (
          <p role="alert" className="text-sm text-destructive">
            {outcome.message}
          </p>
        )}
        {preparing ? (
          <Button type="button" variant="outline" disabled aria-busy="true" className="self-start">
            <Loader2 aria-hidden="true" className="animate-spin" />
            Preparando el archivo…
          </Button>
        ) : (
          <Button type="button" variant="outline" onClick={download} className="self-start">
            {outcome.state === 'error' ? null : <Download aria-hidden="true" />}
            {outcome.state === 'error' ? 'Intentar de nuevo' : 'Descargar Excel'}
          </Button>
        )}
        {outcome.state === 'done' && <Toast onClose={() => setOutcome({ state: 'idle' })}>Se descargó {outcome.name}.</Toast>}
      </section>
    </Card>
  );
}
