'use client';

import { useState, type ReactNode } from 'react';
import { AlertTriangle, Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { requestFile, type FileOutcome } from './file-request';
import type { PrintOutcome } from './print-outcome';
import { useWaiting } from './use-waiting';

type Outcome = { state: 'idle' } | FileOutcome;

type TableDownloadState = { outcome: Outcome; preparing: boolean; download: () => void; dismiss: () => void };

function useTableDownload(href: string, fileName: string): TableDownloadState {
  const [outcome, setOutcome] = useState<Outcome>({ state: 'idle' });
  const [preparing, run] = useWaiting();
  const download = () =>
    run(async () => {
      setOutcome({ state: 'idle' });
      setOutcome(await requestFile(href, fileName));
    });
  return { outcome, preparing, download, dismiss: () => setOutcome({ state: 'idle' }) };
}

const BUTTON = 'min-h-11 min-w-0 flex-1 rounded-[10px] px-2.5 text-sm md:h-9 md:min-h-0 md:flex-none md:rounded-full md:px-3 md:text-[13px] [&_svg]:size-4.5';

function TableDownloadButtons({ state, disabled, className }: { state: TableDownloadState; disabled: boolean; className?: string }) {
  return (
    <div role="group" aria-label="Sacar lo filtrado" className={cn('flex gap-2', className)}>
      {state.preparing ? (
        <Button type="button" variant="outline" disabled aria-busy="true" className={BUTTON}>
          <Loader2 aria-hidden="true" className="animate-spin" />
          Preparando…
        </Button>
      ) : (
        <Button type="button" variant="outline" disabled={disabled} onClick={state.download} className={BUTTON}>
          <Download aria-hidden="true" />
          Descargar Excel
        </Button>
      )}
    </div>
  );
}

function TableDownloadNotice({ state, className }: { state: TableDownloadState; className?: string }) {
  const { outcome } = state;
  if (outcome.state === 'error') {
    return (
      <div role="alert" className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-destructive', className)}>
        <AlertTriangle aria-hidden="true" className="size-4.5 shrink-0" />
        <span className="min-w-[180px] flex-1">{outcome.message}</span>
        <Button type="button" variant="ghost" size="sm" onClick={state.download}>
          Intentar de nuevo
        </Button>
      </div>
    );
  }
  if (outcome.state === 'limit') {
    return (
      <div role="alert" className={cn('flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2.5 text-sm text-warning', className)}>
        <AlertTriangle aria-hidden="true" className="mt-0.5 size-4.5 shrink-0" />
        <span>{outcome.message}</span>
      </div>
    );
  }
  return outcome.state === 'done' ? <Toast onClose={state.dismiss}>Se descargó {outcome.name}.</Toast> : null;
}

type TableDownloadProps = {
  href: string;
  fileName: string;
  disabled: boolean;
  print?: () => Promise<PrintOutcome>;
  children?: (besideTitle: ReactNode) => ReactNode;
};

export function TableDownload({ href, fileName, disabled, print, children }: TableDownloadProps) {
  void print;
  const state = useTableDownload(href, fileName);
  return (
    <>
      {children?.(<TableDownloadButtons state={state} disabled={disabled} />)}
      <TableDownloadButtons state={state} disabled={disabled} className="md:hidden" />
      <TableDownloadNotice state={state} className="md:mx-4 md:mt-3" />
    </>
  );
}
