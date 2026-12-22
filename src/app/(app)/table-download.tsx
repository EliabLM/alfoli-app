'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Download, Loader2, Printer, type LucideIcon } from 'lucide-react';
import type { PrintedMembersSheet, PrintedSheet } from '@/domain/table-download';
import { Button } from '@/components/ui/button';
import { Toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { FILE_FAILED, requestFile, type FileOutcome } from './file-request';
import { LedgerPrintSheet } from './libro/ledger-print-sheet';
import { MembersPrintSheet } from './miembros/members-print-sheet';
import { NeedsConnectionNote } from './offline/needs-connection';
import { useNeedsConnection } from './offline/offline-mode';
import type { PrintOutcome } from './print-outcome';
import { useWaiting } from './use-waiting';

type Outcome = { state: 'idle' } | FileOutcome;

type Action = 'excel' | 'print';

type AnyPrintedSheet = PrintedSheet | PrintedMembersSheet;

type TableDownloadState = {
  outcome: Outcome;
  sheet: AnyPrintedSheet | undefined;
  busy: Record<Action, boolean>;
  download: () => void;
  print: (() => void) | undefined;
  retry: () => void;
  dismiss: () => void;
};

function usePrintedSheet(sheet: AnyPrintedSheet | undefined, clear: () => void) {
  useEffect(() => {
    if (!sheet) return;
    window.addEventListener('afterprint', clear, { once: true });
    window.print();
    return () => window.removeEventListener('afterprint', clear);
  }, [sheet, clear]);
}

function useTableDownload(href: string, fileName: string, request: (() => Promise<PrintOutcome>) | undefined): TableDownloadState {
  const [outcome, setOutcome] = useState<Outcome>({ state: 'idle' });
  const [sheet, setSheet] = useState<AnyPrintedSheet>();
  const [downloading, runDownload] = useWaiting();
  const [printing, runPrint] = useWaiting();
  const last = useRef<Action>('excel');
  const clear = useCallback(() => setSheet(undefined), []);
  usePrintedSheet(sheet, clear);
  const download = () =>
    runDownload(async () => {
      last.current = 'excel';
      setOutcome({ state: 'idle' });
      setOutcome(await requestFile(href, fileName));
    });
  const print = request
    ? () =>
        runPrint(async () => {
          last.current = 'print';
          setOutcome({ state: 'idle' });
          const result = await request().catch((): PrintOutcome => ({ state: 'error', message: FILE_FAILED }));
          if (result.state === 'ready') setSheet(result.sheet);
          else setOutcome(result);
        })
    : undefined;
  return {
    outcome,
    sheet,
    busy: { excel: downloading, print: printing },
    download,
    print,
    retry: () => (last.current === 'print' && print ? print() : download()),
    dismiss: () => setOutcome({ state: 'idle' }),
  };
}

const BUTTON = 'min-h-11 min-w-0 flex-1 rounded-[10px] px-2.5 text-sm md:h-9 md:min-h-0 md:flex-none md:rounded-full md:px-3 md:text-[13px] [&_svg]:size-4.5';

function ActionButton({ busy, disabled, onClick, icon: Icon, note, children }: { busy: boolean; disabled: boolean; onClick: () => void; icon: LucideIcon; note?: string; children: string }) {
  if (busy) {
    return (
      <Button type="button" variant="outline" disabled aria-busy="true" className={BUTTON}>
        <Loader2 aria-hidden="true" className="animate-spin" />
        Preparando…
      </Button>
    );
  }
  return (
    <Button type="button" variant="outline" disabled={disabled} aria-describedby={note} onClick={onClick} className={BUTTON}>
      <Icon aria-hidden="true" />
      {children}
    </Button>
  );
}

function TableDownloadButtons({ state, disabled, className }: { state: TableDownloadState; disabled: boolean; className?: string }) {
  const offline = useNeedsConnection();
  const note = useId();
  const buttons = (
    <div role="group" aria-label="Sacar lo filtrado" className={cn('flex gap-2', !offline && className)}>
      <ActionButton busy={state.busy.excel} disabled={disabled || offline} note={offline ? note : undefined} onClick={state.download} icon={Download}>
        Descargar Excel
      </ActionButton>
      {state.print && (
        <ActionButton busy={state.busy.print} disabled={disabled || offline} note={offline ? note : undefined} onClick={state.print} icon={Printer}>
          Imprimir
        </ActionButton>
      )}
    </div>
  );
  if (!offline) return buttons;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {buttons}
      <NeedsConnectionNote id={note} />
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
        <Button type="button" variant="ghost" size="sm" onClick={state.retry}>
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
  const state = useTableDownload(href, fileName, print);
  return (
    <>
      {children?.(<TableDownloadButtons state={state} disabled={disabled} />)}
      <TableDownloadButtons state={state} disabled={disabled} className="md:hidden" />
      <TableDownloadNotice state={state} className="md:mx-4 md:mt-3" />
      {state.sheet &&
        createPortal(state.sheet.layout === 'MEMBERS' ? <MembersPrintSheet sheet={state.sheet} /> : <LedgerPrintSheet sheet={state.sheet} />, document.body)}
    </>
  );
}
