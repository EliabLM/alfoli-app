'use client';

import { useActionState, useEffect, useId, useState } from 'react';
import type { Channel } from '@/domain/ledger';
import { formatPesos, groupPesos } from '@/domain/money';
import type { OpeningSheet } from '@/domain/opening-balance';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { INITIAL_FORM_STATE } from '../form-state';
import { NotLoaded } from '../load-state';
import type { Reloading } from '../use-reloadable';
import { saveOpeningBalancesAction } from './actions';
import { Block } from './count-section';
import { CHANNEL_LABEL } from './channel-label';
import { typed } from './real-money-section';

// The opening balances (Saldos iniciales) of the first reconciliation. The
// Design has no screen for them: it uses its fields, in a group per fund with
// the two channels side by side, so it reads the same on a phone.

const CHANNELS: Channel[] = ['CASH', 'TRANSFER'];
const key = (fundId: string, channel: Channel) => `${fundId}:${channel}`;

/** What the fields show for what is saved; empty where a fund holds nothing. */
function savedValues(sheet: OpeningSheet): Record<string, string> {
  return Object.fromEntries(
    sheet.lines.flatMap((line) => CHANNELS.map((channel) => [key(line.fundId, channel), line[channel] ? typed(line[channel]) : ''])),
  );
}

function Totals({ sheet }: { sheet: OpeningSheet }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-1 border-t border-border pt-3 text-sm">
      {CHANNELS.map((channel) => (
        <div key={channel} className="contents">
          <dt>{CHANNEL_LABEL[channel]}</dt>
          <dd className="text-right font-bold tabular-nums">{formatPesos(sheet.totals[channel])}</dd>
        </div>
      ))}
      <dt className="font-medium">Total de saldos iniciales</dt>
      <dd data-testid="opening-total" className="text-right font-serif text-2xl font-bold tabular-nums">
        {formatPesos(sheet.totals.total)}
      </dd>
    </dl>
  );
}

function OpeningForm({
  reconciliationId,
  meetingDate,
  sheet,
  reloading,
  onSaved,
  onUnsaved,
}: {
  reconciliationId: string;
  meetingDate: string;
  sheet: OpeningSheet;
  reloading: Reloading;
  onSaved: () => void;
  onUnsaved: (unsaved: boolean) => void;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(saveOpeningBalancesAction, INITIAL_FORM_STATE);
  const stored = savedValues(sheet);
  const [values, setValues] = useState(stored);
  const [date, setDate] = useState(sheet.date ?? meetingDate);
  const [saved, setSaved] = useState(false);

  const unsaved =
    sheet.lines.some((line) =>
      CHANNELS.some((channel) => (values[key(line.fundId, channel)] ?? '') !== stored[key(line.fundId, channel)]),
    ) ||
    (sheet.date !== null && date !== sheet.date);

  useEffect(() => {
    if (!state.done) return;
    setSaved(true);
    onSaved();
    // `onSaved` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);
  useEffect(() => onUnsaved(unsaved), [unsaved, onUnsaved]);
  // Without the new figures, what was just saved still differs from the old ones.
  const dirty = unsaved && !(saved && reloading.status !== 'ready');

  return (
    <form action={action} noValidate className="space-y-3">
      <input type="hidden" name="reconciliationId" value={reconciliationId} />
      <div className="space-y-1.5 sm:max-w-56">
        <Label htmlFor={`${id}-date`}>Fecha de los saldos</Label>
        <Input id={`${id}-date`} name="date" type="date" max={meetingDate} value={date} onChange={(event) => setDate(event.target.value)} />
        <p className="text-sm text-muted-foreground">La de la última reunión en el libro de papel.</p>
      </div>
      {sheet.lines.map((line) => (
        <fieldset key={line.fundId} className="min-w-0 rounded-lg border border-border p-3">
          <legend className="px-1 text-sm font-semibold break-words">{line.name}</legend>
          <div className="grid grid-cols-2 gap-3">
            {CHANNELS.map((channel) => {
              const field = key(line.fundId, channel);
              return (
                <div key={channel} className="min-w-0 space-y-1.5">
                  <Label htmlFor={`${id}-${field}`}>{CHANNEL_LABEL[channel]}</Label>
                  <Input
                    id={`${id}-${field}`}
                    name={`balance:${field}`}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="0"
                    className="text-right tabular-nums"
                    value={values[field] ?? ''}
                    onChange={(event) => {
                      setSaved(false);
                      setValues((current) => ({ ...current, [field]: groupPesos(event.target.value) }));
                    }}
                  />
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
      <NotLoaded reloading={reloading} what="los saldos iniciales" />
      {reloading.status === 'ready' && <Totals sheet={sheet} />}
      {state.error && (
        <Alert variant="destructive" role="alert">
          {state.error}
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? 'Guardando…' : 'Guardar saldos iniciales'}
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {pending ? '' : dirty ? 'Hay cambios sin guardar' : saved ? 'Guardado' : ''}
        </p>
      </div>
    </form>
  );
}

/** What each fund held in each channel. A pastor reads the same figures, without the fields. */
export function OpeningSection({
  reconciliationId,
  meetingDate,
  sheet,
  canWrite,
  reloading,
  onSaved,
  onUnsaved,
}: {
  reconciliationId: string;
  meetingDate: string;
  sheet: OpeningSheet;
  canWrite: boolean;
  reloading: Reloading;
  onSaved: () => void;
  onUnsaved: (unsaved: boolean) => void;
}) {
  const loaded = sheet.lines.filter((line) => line.total > 0n);
  return (
    <Block
      title="Saldos por fondo"
      hint="Lo que quedó en cada fondo, en efectivo y en la cuenta, al terminar la última reunión en papel. Deje vacío lo que no tenga plata."
    >
      {canWrite ? (
        <OpeningForm
          reconciliationId={reconciliationId}
          meetingDate={meetingDate}
          sheet={sheet}
          reloading={reloading}
          onSaved={onSaved}
          onUnsaved={onUnsaved}
        />
      ) : reloading.status !== 'ready' ? (
        <NotLoaded reloading={reloading} what="los saldos iniciales" />
      ) : loaded.length === 0 ? (
        <p className="text-sm text-muted-foreground">El tesorero todavía no ha anotado los saldos.</p>
      ) : (
        <>
          <ul className="divide-y divide-secondary">
            {loaded.map((line) => (
              <li key={line.fundId} className="space-y-0.5 py-2 text-sm">
                <p className="font-semibold break-words">{line.name}</p>
                {CHANNELS.map((channel) => (
                  <p key={channel} className="flex justify-between gap-3">
                    <span className="text-muted-foreground">{CHANNEL_LABEL[channel]}</span>
                    <span className="tabular-nums">{formatPesos(line[channel])}</span>
                  </p>
                ))}
              </li>
            ))}
          </ul>
          <Totals sheet={sheet} />
        </>
      )}
    </Block>
  );
}
