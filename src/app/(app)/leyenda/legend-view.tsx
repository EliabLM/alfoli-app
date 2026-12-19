'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Copy, Download, Loader2, Printer } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Segmented, segmentedItemClassName } from '@/components/ui/segmented';
import { Toast } from '@/components/ui/toast';
import { LEGEND_KINDS, LEGEND_LABELS, type EnvelopeLegend, type LegendKind } from '@/domain/envelope-legend';
import { shortUrl } from '@/domain/public-pages';
import { cn } from '@/lib/utils';
import { saveFile } from '../download-file';
import { useWaiting } from '../use-waiting';

export type LegendViewProps = {
  legends: Record<LegendKind, EnvelopeLegend>;
  policyUrl: string | null;
  detailsHref: string | null;
};

const FAILED = 'No pudimos preparar la leyenda. Intente de nuevo.';

const LIMIT = 30_000;

const NAME_OF_FILE = /filename\*=UTF-8''([^;]+)/i;

const CONTACT_LINE: Record<LegendKind, number> = { ENVELOPE: 5, STAMP: 3 };

function nameIn(disposition: string | null, fallback: string): string {
  const encoded = disposition?.match(NAME_OF_FILE)?.[1];
  if (!encoded) return fallback;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return fallback;
  }
}

async function reasonOf(answer: Response): Promise<string> {
  if (answer.status !== 403) return FAILED;
  try {
    const { error } = (await answer.json()) as { error?: unknown };
    return typeof error === 'string' && error ? error : FAILED;
  } catch {
    return FAILED;
  }
}

type Outcome = { state: 'idle' } | { state: 'done'; message: string } | { state: 'error'; message: string };

function Line({ line }: { line: EnvelopeLegend['lines'][number] }) {
  return (
    <>
      {line.map((segment, index) =>
        segment.kind === 'gap' ? (
          <span key={index} data-field="gap" className="rounded bg-warning-soft px-1 text-warning print:bg-transparent print:text-foreground">
            {segment.text}
          </span>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}

export function LegendView({ legends, policyUrl, detailsHref }: LegendViewProps) {
  const [kind, setKind] = useState<LegendKind>('ENVELOPE');
  const [outcome, setOutcome] = useState<Outcome>({ state: 'idle' });
  const [working, run] = useWaiting();
  const legend = legends[kind];

  const ask = async (format: 'TEXT' | 'PRINT'): Promise<Response | null> => {
    try {
      const answer = await fetch('/leyenda/descargar', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, format }),
        signal: AbortSignal.timeout(LIMIT),
      });
      if (answer.ok) return answer;
      setOutcome({ state: 'error', message: await reasonOf(answer) });
    } catch {
      setOutcome({ state: 'error', message: FAILED });
    }
    return null;
  };

  const download = () =>
    run(async () => {
      setOutcome({ state: 'idle' });
      const answer = await ask('TEXT');
      if (!answer) return;
      const name = nameIn(answer.headers.get('content-disposition'), 'leyenda.txt');
      saveFile(await answer.blob(), name);
      setOutcome({ state: 'done', message: `Se descargó ${name}.` });
    });

  const print = () =>
    run(async () => {
      setOutcome({ state: 'idle' });
      if (await ask('PRINT')) window.print();
    });

  const copy = async () => {
    if (!policyUrl) return;
    try {
      await navigator.clipboard.writeText(policyUrl);
      setOutcome({ state: 'done', message: 'Se copió la dirección.' });
    } catch {
      setOutcome({ state: 'error', message: 'No pudimos copiar la dirección. Selecciónela y cópiela a mano.' });
    }
  };

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-6 sm:py-8 print:max-w-none print:p-0">
      <header className="print:hidden">
        <h1 className="text-2xl font-semibold tracking-tight">Leyenda del sobre</h1>
        <p className="mt-1 leading-6 text-muted-foreground">
          Imprímala en los sobres del diezmo o mande a hacer un sello. Con la casilla marcada y la firma, el miembro autoriza que se use su nombre.
        </p>
      </header>

      {legend.missingContact && (
        <Alert variant="warning" className="items-start print:hidden">
          <p>
            Falta el contacto para consultas: la línea {CONTACT_LINE[kind]} queda incompleta.{' '}
            {detailsHref && (
              <Link href={detailsHref} className="font-semibold underline underline-offset-2">
                Completarlo
              </Link>
            )}
          </p>
        </Alert>
      )}

      <fieldset className="print:hidden">
        <legend className="sr-only">Cuál leyenda</legend>
        <Segmented>
          {LEGEND_KINDS.map((option) => (
            <label key={option} className={segmentedItemClassName(kind === option)}>
              <input
                type="radio"
                name="legend"
                value={option}
                className="sr-only"
                checked={kind === option}
                onChange={() => setKind(option)}
              />
              {LEGEND_LABELS[option]}
            </label>
          ))}
        </Segmented>
      </fieldset>

      <Card className="p-4 print:rounded-none print:border-2 print:border-foreground print:p-5 print:shadow-none">
        <ol aria-label="Líneas de la leyenda" className="flex flex-col gap-2.5 text-[15px] leading-6 print:text-base">
          {legend.lines.map((line, index) => (
            <li key={index} className="flex gap-2.5">
              <span aria-hidden="true" className="w-4 flex-none text-right text-[13px] leading-6 text-muted-foreground tabular-nums print:hidden">
                {index + 1}
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <Line line={line} />
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-4 border-t border-dashed border-border pt-3 font-mono text-[13px] leading-6 whitespace-pre-wrap [overflow-wrap:anywhere] print:border-foreground print:text-sm">
          {legend.signature}
        </p>
      </Card>

      {outcome.state === 'error' && (
        <p role="alert" className="text-sm text-destructive print:hidden">
          {outcome.message}
        </p>
      )}

      <div className="flex flex-wrap gap-2 print:hidden">
        <Button type="button" onClick={print} disabled={working}>
          {working ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Printer aria-hidden="true" />}
          Imprimir
        </Button>
        <Button type="button" variant="outline" onClick={download} disabled={working}>
          <Download aria-hidden="true" />
          Descargar texto
        </Button>
      </div>

      <Card asChild className={cn('flex flex-col gap-2 p-4 print:hidden')}>
        <section aria-labelledby="legend-address-title">
          <h2 id="legend-address-title" className="font-sans text-base font-semibold">
            Dirección pública de su política
          </h2>
          {policyUrl ? (
            <>
              <p className="text-sm leading-5 text-muted-foreground">Va en la línea {CONTACT_LINE[kind]}. Cualquiera la abre sin entrar a Alfolí.</p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 rounded-lg bg-muted px-3 py-2 text-sm [overflow-wrap:anywhere]">{shortUrl(policyUrl)}</code>
                <Button type="button" variant="outline" onClick={copy}>
                  <Copy aria-hidden="true" />
                  Copiar
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm leading-5 text-muted-foreground">
              Todavía no está disponible: la leyenda deja esa línea por completar hasta que la página pública esté abierta.
            </p>
          )}
        </section>
      </Card>

      {outcome.state === 'done' && <Toast onClose={() => setOutcome({ state: 'idle' })}>{outcome.message}</Toast>}
    </main>
  );
}
