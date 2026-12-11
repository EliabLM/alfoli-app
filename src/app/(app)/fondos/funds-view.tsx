'use client';

import { useActionState, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Pencil, Plus, TriangleAlert, X } from 'lucide-react';
import type { FundCard, FundsOverview, InactiveFund } from '@/domain/fund-ledger';
import { deactivationRefusal } from '@/domain/funds';
import { formatPesos } from '@/domain/money';
import { dayLabel } from '@/domain/time';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { INITIAL_FORM_STATE, type FormState } from '../form-state';
import { NotLoaded } from '../load-state';
import { MORE_HREF } from '../navigation';
import { useReloadable } from '../use-reloadable';
import { CreateFundDialog } from './create-fund-dialog';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
export type FundActions = { create: Action; rename: Action; change: Action; load: () => Promise<FundsOverview> };

// Screen "Fondos" of the Alfolí Design (spec 168): a card for each set-aside
// fund with its balance, whose top opens its ledger; below, the deactivated ones,
// folded.

/** Runs `onDone` once each time the action finishes without an error. */
function useOnDone(state: FormState, onDone: () => void) {
  useEffect(() => {
    if (state.done) onDone();
    // `onDone` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);
}

function RenameForm({ fund, action, onRenamed, onCancel }: { fund: FundCard; action: Action; onRenamed: () => void; onCancel: () => void }) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  const [name, setName] = useState(fund.name);
  const id = useId();
  useOnDone(state, onRenamed);

  return (
    <form action={submit} noValidate className="flex flex-col gap-2 border-t border-border px-4 pt-3 pb-4">
      <input type="hidden" name="fundId" value={fund.id} />
      <Label htmlFor={id}>Nuevo nombre</Label>
      <Input id={id} name="name" autoComplete="off" autoFocus value={name} onChange={(event) => setName(event.target.value)} />
      <FormError error={state.error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          Guardar
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

/** The amber notice of a fund that cannot be deactivated. */
function Refusal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div role="alert" className="mx-2 mb-2 flex items-start gap-2 rounded-lg bg-warning-soft py-2.5 pr-1 pl-3 text-sm leading-5 text-warning">
      <TriangleAlert aria-hidden="true" className="mt-px size-[18px] shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
      <button type="button" aria-label="Cerrar aviso" onClick={onClose} className="-my-2.5 flex size-11 shrink-0 items-center justify-center rounded-lg">
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

/** «¿Desactivar?»: it asks first, and says why if the server refuses. */
function DeactivateQuestion({
  fund,
  action,
  onDeactivated,
  onClose,
  onRefused,
}: {
  fund: FundCard;
  action: Action;
  onDeactivated: () => void;
  onClose: () => void;
  onRefused: () => void;
}) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  useOnDone(state, onDeactivated);
  // Refused: the balance on screen may not be the one of the fund any more.
  useEffect(() => {
    if (state.error) onRefused();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  if (state.error) return <Refusal onClose={onClose}>{state.error}</Refusal>;
  return (
    <form action={submit} className="mx-2 mb-2 flex flex-col gap-2.5 rounded-lg bg-muted p-3">
      <input type="hidden" name="fundId" value={fund.id} />
      <input type="hidden" name="operation" value="deactivate" />
      <p className="text-sm leading-5">
        ¿Desactivar «{fund.name}»? Su rubro de traslado deja de salir en el reparto. Puede reactivarlo cuando quiera.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          Desactivar
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

type Panel = 'rename' | 'deactivate' | null;

function FundItem({
  fund,
  canWrite,
  isNew,
  actions,
  onChanged,
  onRefused,
}: {
  fund: FundCard;
  canWrite: boolean;
  isNew: boolean;
  actions: FundActions;
  onChanged: (message: string) => void;
  onRefused: () => void;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const nameId = useId();
  const isTitheOfTithes = fund.kind === 'TITHE_OF_TITHES';
  const refusal = deactivationRefusal(fund.balance);
  const close = () => setPanel(null);

  return (
    <li
      aria-labelledby={nameId}
      className={cn(
        'flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card',
        isNew && 'bg-new-row',
        panel === 'deactivate' && refusal && 'border-warning',
      )}
    >
      <Link
        href={`/fondos/${fund.id}`}
        aria-label={`${fund.name}: saldo ${formatPesos(fund.balance)}. Abrir su libro`}
        className="flex items-start gap-2 p-4 outline-none hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:ring-inset"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span id={nameId} className="font-serif text-[19px] leading-6 font-semibold [overflow-wrap:anywhere]">
            {fund.name}
          </span>
          {isTitheOfTithes && (
            <Badge variant="reconciled" className="self-start">
              Recibe el 10 % de los diezmos
            </Badge>
          )}
          <b className={cn('mt-1 font-serif text-[28px] leading-[34px] tabular-nums', fund.balance < 0n && 'text-destructive')}>
            {formatPesos(fund.balance)}
          </b>
          <span className="text-[13px] leading-[18px] break-words text-muted-foreground">{fund.last}</span>
        </span>
        <ChevronRight aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
      </Link>
      {canWrite && panel !== 'rename' && (
        <div className="flex flex-wrap gap-1 border-t border-border px-2 pt-1 pb-2">
          <Button type="button" variant="ghost" size="sm" className="text-foreground" onClick={() => setPanel('rename')}>
            <Pencil aria-hidden="true" className="size-4" />
            Renombrar
          </Button>
          {isTitheOfTithes ? (
            <span className="flex items-center px-2.5 text-[13px] text-muted-foreground">No se desactiva</span>
          ) : (
            panel !== 'deactivate' && (
              <Button type="button" variant="ghost" size="sm" className="text-foreground" onClick={() => setPanel('deactivate')}>
                Desactivar
              </Button>
            )
          )}
        </div>
      )}
      {panel === 'rename' && (
        <RenameForm
          fund={fund}
          action={actions.rename}
          onCancel={close}
          onRenamed={() => {
            close();
            onChanged('Se guardó el nombre. Su rubro de traslado sigue apuntando a este fondo.');
          }}
        />
      )}
      {panel === 'deactivate' &&
        (refusal ? (
          <Refusal onClose={close}>{refusal}</Refusal>
        ) : (
          <DeactivateQuestion
            fund={fund}
            action={actions.change}
            onClose={close}
            onRefused={onRefused}
            onDeactivated={() => {
              close();
              onChanged(`Se desactivó «${fund.name}» y su rubro de traslado. Puede reactivarlo abajo, en Desactivados.`);
            }}
          />
        ))}
    </li>
  );
}

function InactiveItem({
  fund,
  canWrite,
  action,
  onChanged,
}: {
  fund: InactiveFund;
  canWrite: boolean;
  action: Action;
  onChanged: (message: string) => void;
}) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  const nameId = useId();
  useOnDone(state, () => onChanged(`Se reactivó «${fund.name}» y su rubro de traslado; vuelve a salir en el reparto.`));

  return (
    <li aria-labelledby={nameId} className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-input px-3.5 py-3">
      <div className="flex min-w-40 flex-1 flex-col gap-0.5">
        <Link
          id={nameId}
          href={`/fondos/${fund.id}`}
          className="text-[15px] font-semibold break-words text-muted-foreground underline-offset-4 hover:underline"
        >
          {fund.name}
        </Link>
        <span className="text-[13px] text-muted-foreground">
          {`${formatPesos(fund.balance)} · Desactivado${fund.deactivatedOn ? ` el ${dayLabel(fund.deactivatedOn)}` : ''}`}
        </span>
      </div>
      {canWrite && (
        <form action={submit}>
          <input type="hidden" name="fundId" value={fund.id} />
          <input type="hidden" name="operation" value="activate" />
          <Button type="submit" variant="outline" disabled={pending}>
            Reactivar
          </Button>
        </form>
      )}
      <div className="basis-full empty:hidden">
        <FormError error={state.error} />
      </div>
    </li>
  );
}

/**
 * The set-aside funds. The list is state of the screen: after a change it asks
 * for it again, as Cuentas does (see ./actions.ts). The treasurer creates and
 * changes them; a pastor only reads. None is deleted from here.
 */
export function FundsView({ overview, canWrite, actions }: { overview: FundsOverview; canWrite: boolean; actions: FundActions }) {
  const { data, status, reload, retry } = useReloadable(overview, actions.load);
  const [notice, setNotice] = useState<{ id: number; message: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const newId = useRef<string | undefined>(undefined);
  const changed = (message: string) => {
    setNotice({ id: Date.now(), message });
    reload();
  };
  const { funds, inactive, total } = data;
  const onlyTithe = funds.length === 1 && funds[0].kind === 'TITHE_OF_TITHES' && inactive.length === 0;

  return (
    <main className="mx-auto flex max-w-[960px] flex-col gap-3.5 px-4 pt-4 pb-40 md:px-8 md:pt-7 md:pb-12">
      <header className="flex flex-col gap-1">
        <Link
          href={MORE_HREF}
          aria-label="Volver a Más"
          className="-ml-1 flex h-11 w-fit items-center gap-1 text-[15px] font-semibold text-primary md:hidden"
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
          Más
        </Link>
        <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Fondos</h1>
        <p className="text-[15px] leading-[22px] text-muted-foreground">Plata apartada para un destino. Toque un fondo para ver su libro.</p>
      </header>

      {status !== 'ready' ? (
        <Card className="px-4">
          <NotLoaded reloading={{ status, retry }} what="los fondos" />
        </Card>
      ) : (
        <>
          {canWrite && (
            <Button type="button" className="self-start" onClick={() => setCreating(true)}>
              <Plus aria-hidden="true" />
              Crear fondo
            </Button>
          )}
          <div className="flex flex-wrap items-baseline justify-between gap-3 rounded-xl bg-muted px-3.5 py-3 text-sm text-muted-foreground">
            <span>{`${funds.length} ${funds.length === 1 ? 'fondo apartado' : 'fondos apartados'}`}</span>
            <span>
              En total <b className="text-[17px] text-foreground tabular-nums">{formatPesos(total)}</b>
            </span>
          </div>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(280px,100%),1fr))] items-start gap-3.5">
            {funds.map((fund) => (
              <FundItem
                key={fund.id}
                fund={fund}
                canWrite={canWrite}
                isNew={fund.id === newId.current}
                actions={actions}
                onChanged={changed}
                onRefused={reload}
              />
            ))}
          </ul>
          {onlyTithe && canWrite && (
            <p className="rounded-xl bg-accent px-3.5 py-3 text-[15px] leading-[22px] text-accent-foreground">
              Por ahora la iglesia solo tiene el Diezmo de diezmos. Cree un fondo para apartar plata con un destino, como protemplo o
              misiones.
            </p>
          )}
          {inactive.length > 0 && (
            <section className="flex flex-col gap-2">
              <button
                type="button"
                aria-expanded={showInactive}
                onClick={() => setShowInactive(!showInactive)}
                className="flex min-h-11 w-fit items-center gap-1.5 rounded-lg px-1 text-[15px] font-semibold text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
              >
                <ChevronRight aria-hidden="true" className={cn('size-[18px]', showInactive && 'rotate-90')} />
                {`Desactivados (${inactive.length})`}
              </button>
              {showInactive && (
                <ul className="flex flex-col gap-2">
                  {inactive.map((fund) => (
                    <InactiveItem key={fund.id} fund={fund} canWrite={canWrite} action={actions.change} onChanged={changed} />
                  ))}
                </ul>
              )}
            </section>
          )}
          <p className="text-[13px] leading-[18px] text-muted-foreground">
            La plata de los fondos la guardan los pastores aparte: no entra en la conciliación. Entra solo por el reparto y sale solo con
            una salida, en el libro de cada fondo.
          </p>
        </>
      )}

      {canWrite && (
        <CreateFundDialog
          open={creating}
          onOpenChange={setCreating}
          action={actions.create}
          onCreated={({ name, id }) => {
            newId.current = id;
            changed(`Se creó el fondo «${name}» y su rubro de traslado. Saldrá en el próximo reparto.`);
          }}
        />
      )}
      {notice && (
        <Toast key={notice.id} onClose={() => setNotice(null)}>
          {notice.message}
        </Toast>
      )}
    </main>
  );
}
