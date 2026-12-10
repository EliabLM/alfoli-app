'use client';

import { useActionState, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, ChevronLeft, Lock } from 'lucide-react';
import { formatPesos } from '@/domain/money';
import type { AccountCatalog, AccountWithBalance } from '@/server/treasury';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { INITIAL_FORM_STATE, type FormState } from '../form-state';
import { transferPath } from '../libro/transfer-path';
import { NotLoaded } from '../load-state';
import { MORE_HREF } from '../navigation';
import { useReloadable } from '../use-reloadable';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
export type AccountActions = { create: Action; rename: Action; change: Action; load: () => Promise<AccountCatalog> };

// Screen "Cuentas" of the Alfolí Design (spec 155): on a phone, the form and a
// list of the active accounts and another of the deactivated ones; where there
// is room, one table with the form beside it.

/** The columns of the table: account, balance, state and what can be done. */
const COLUMNS = '@xl:grid-cols-[minmax(0,1fr)_7rem_6rem_14.5rem] @xl:gap-x-3';

const cleaned = (name: string) => name.trim().replace(/\s+/g, ' ');

/** Runs `onDone` once each time the action finishes without an error. */
function useOnDone(state: FormState, onDone: () => void) {
  useEffect(() => {
    if (state.done) onDone();
    // `onDone` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);
}

function NewAccountForm({ action, onCreated }: { action: Action; onCreated: (name: string) => void }) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  // Controlled, so a refused name stays to be corrected (React resets the form after each action).
  const [name, setName] = useState('');
  useOnDone(state, () => {
    onCreated(cleaned(name));
    setName('');
  });

  return (
    <Card asChild>
      <form action={submit} aria-label="Cuenta nueva" noValidate className="flex flex-col gap-2.5 p-4 lg:w-[300px] lg:flex-none lg:p-5">
        <h2 className="hidden text-xl font-semibold lg:block">Cuenta nueva</h2>
        <Label htmlFor="new-account-name">Nombre de la cuenta nueva</Label>
        <Input
          id="new-account-name"
          name="name"
          autoComplete="off"
          placeholder="Ej.: Nequi del pastor"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <FormError error={state.error} />
        <Button type="submit" disabled={pending}>
          {pending ? 'Creando…' : 'Crear cuenta'}
        </Button>
        <p className="hidden text-[13px] text-muted-foreground lg:block">
          Una por cada Nequi o cuenta de banco donde llegue plata. El nombre no se puede repetir.
        </p>
      </form>
    </Card>
  );
}

function RenameForm({
  account,
  action,
  onRenamed,
  onCancel,
}: {
  account: AccountWithBalance;
  action: Action;
  onRenamed: (name: string) => void;
  onCancel: () => void;
}) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  const [name, setName] = useState(account.name);
  const id = useId();
  useOnDone(state, () => onRenamed(cleaned(name)));

  return (
    <form action={submit} noValidate className="col-span-full flex max-w-sm flex-col gap-2">
      <input type="hidden" name="accountId" value={account.id} />
      <Label htmlFor={id}>Nuevo nombre</Label>
      <Input id={id} name="name" autoComplete="off" autoFocus value={name} onChange={(event) => setName(event.target.value)} />
      <FormError error={state.error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          Guardar
        </Button>
        <Button variant="outline" type="button" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

/**
 * One account. Efectivo is fixed. An account is deactivated without asking,
 * as it can be reactivated; when it still holds money the row says why it
 * cannot, with the way to move it.
 */
function AccountRow({
  account,
  canWrite,
  actions,
  renaming,
  onRenaming,
  onChanged,
  onRefused,
}: {
  account: AccountWithBalance;
  canWrite: boolean;
  actions: AccountActions;
  renaming: boolean;
  onRenaming: (renaming: boolean) => void;
  onChanged: (message: string) => void;
  onRefused: () => void;
}) {
  const [change, submit, pending] = useActionState(actions.change, INITIAL_FORM_STATE);
  const nameId = useId();
  const cash = account.kind === 'CASH';
  // What was asked, for the message: the account may have moved to the other list by then.
  const asked = useRef('');
  useOnDone(change, () => onChanged(asked.current));
  // Refused: the balance on screen may not be the one in the book any more.
  useEffect(() => {
    if (change.error) onRefused();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [change]);

  return (
    <li
      aria-labelledby={nameId}
      className={cn('grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-border px-4 py-3.5 last:border-b-0', COLUMNS)}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span id={nameId} className={cn('text-base font-semibold break-words @xl:text-sm', !account.active && 'text-muted-foreground')}>
            {account.name}
          </span>
          {cash && (
            <Badge variant="restricted" className="gap-1">
              <Lock aria-hidden="true" className="size-3" />
              Fija
            </Badge>
          )}
          {!account.active && (
            <Badge variant="unnoted" className="@xl:hidden">
              Desactivada
            </Badge>
          )}
        </div>
        {account.active && <span className="text-[13px] text-muted-foreground @xl:hidden">Saldo</span>}
      </div>
      <b
        className={cn(
          'text-right whitespace-nowrap tabular-nums',
          account.balance < 0n ? 'text-destructive' : !account.active && 'text-muted-foreground',
        )}
      >
        {formatPesos(account.balance)}
      </b>
      <div className="hidden @xl:block">
        <Badge variant={account.active ? 'reconciled' : 'unnoted'}>{account.active ? 'Activa' : 'Desactivada'}</Badge>
      </div>
      {canWrite && !cash && !renaming && (
        <form action={submit} className="col-span-full flex flex-wrap gap-2 @xl:col-span-1 @xl:col-start-4 @xl:row-start-1 @xl:justify-end">
          <input type="hidden" name="accountId" value={account.id} />
          {account.active ? (
            <>
              <Button variant="outline" size="sm" type="button" onClick={() => onRenaming(true)}>
                Renombrar
              </Button>
              <Button
                variant="outline"
                size="sm"
                type="submit"
                name="operation"
                value="deactivate"
                disabled={pending}
                onClick={() => (asked.current = `Se desactivó «${account.name}». Ya no aparece al registrar.`)}
              >
                Desactivar
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              size="sm"
              type="submit"
              name="operation"
              value="activate"
              disabled={pending}
              onClick={() => (asked.current = `Se reactivó «${account.name}».`)}
            >
              Reactivar
            </Button>
          )}
        </form>
      )}
      {cash && (
        <p className="col-span-full text-[13px] text-muted-foreground">
          Aquí se registra el efectivo que tienen los pastores. No se renombra ni se desactiva.
        </p>
      )}
      {renaming && (
        <RenameForm
          account={account}
          action={actions.rename}
          onCancel={() => onRenaming(false)}
          onRenamed={(name) => {
            onRenaming(false);
            onChanged(`Se cambió el nombre a «${name}».`);
          }}
        />
      )}
      {change.error && !renaming && (
        <Alert variant="warning" role="alert" className="col-span-full">
          <span>{change.error}</span>
          {account.active && account.balance !== 0n && (
            <Link
              href={transferPath(account.id)}
              className="mt-1 flex min-h-11 w-fit items-center gap-1.5 font-bold underline"
            >
              <ArrowLeftRight aria-hidden="true" className="size-4" />
              Trasladar entre cuentas
            </Link>
          )}
        </Alert>
      )}
    </li>
  );
}

/**
 * The catalog of accounts. The list is state of the screen: after a change it
 * asks for it again, as Miembros does (see ./actions.ts). The treasurer
 * creates and changes accounts; a pastor only reads. None is deleted.
 */
export function AccountsView({ catalog, canWrite, actions }: { catalog: AccountCatalog; canWrite: boolean; actions: AccountActions }) {
  const { data, status, reload, retry } = useReloadable(catalog, actions.load);
  const [notice, setNotice] = useState<{ id: number; message: string } | null>(null);
  const [renamingId, setRenamingId] = useState<string>();
  const changed = (message: string) => {
    setNotice({ id: Date.now(), message });
    reload();
  };

  const active = data.accounts.filter((account) => account.active);
  const inactive = data.accounts.filter((account) => !account.active);
  const rows = (accounts: AccountWithBalance[]) => (
    <ul className="overflow-hidden rounded-xl border border-border bg-card @xl:rounded-none @xl:border-0 @xl:border-b">
      {accounts.map((account) => (
        <AccountRow
          key={account.id}
          account={account}
          canWrite={canWrite}
          actions={actions}
          renaming={renamingId === account.id}
          onRenaming={(renaming) => setRenamingId(renaming ? account.id : undefined)}
          onChanged={changed}
          onRefused={reload}
        />
      ))}
    </ul>
  );
  const heading = 'mt-1 font-sans text-[13px] font-semibold tracking-[.04em] text-muted-foreground uppercase @xl:sr-only';

  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-40 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <header className="flex max-w-[760px] flex-col gap-1">
        <Link
          href={MORE_HREF}
          aria-label="Volver a Más"
          className="-ml-1 flex h-11 w-fit items-center gap-1 text-[15px] font-semibold text-primary md:hidden"
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
          Más
        </Link>
        <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Cuentas</h1>
        <p className="text-sm text-muted-foreground md:text-[15px]">
          Dónde está la plata: el efectivo que tienen los pastores y cada Nequi o cuenta de banco. El fondo dice para qué es la plata; la
          cuenta, dónde está.
        </p>
      </header>

      {!canWrite && (
        <Alert variant="info" className="max-w-[760px]">
          Usted ve las cuentas en modo de solo lectura.
        </Alert>
      )}

      {status !== 'ready' ? (
        <Card className="px-4">
          <NotLoaded reloading={{ status, retry }} what="las cuentas" />
        </Card>
      ) : (
        <div className="flex flex-col gap-4 lg:flex-row-reverse lg:items-start lg:gap-5">
          {canWrite && <NewAccountForm action={actions.create} onCreated={(name) => changed(`Se creó «${name}». Ya puede elegirla al registrar.`)} />}
          <div className="@container flex min-w-0 flex-1 flex-col gap-4">
            <div className="flex flex-col gap-4 @xl:gap-0 @xl:overflow-hidden @xl:rounded-xl @xl:border @xl:border-border @xl:bg-card">
              <div
                aria-hidden="true"
                className={cn('hidden border-b border-border px-4 py-2.5 text-xs font-semibold tracking-[.04em] text-muted-foreground uppercase @xl:grid', COLUMNS)}
              >
                <span>Cuenta</span>
                <span className="text-right">Saldo</span>
                <span>Estado</span>
              </div>
              <section aria-labelledby="active-accounts" className="flex flex-col gap-2 @xl:gap-0">
                <h2 id="active-accounts" className={heading}>
                  Activas
                </h2>
                {rows(active)}
              </section>
              {inactive.length > 0 && (
                <section aria-labelledby="inactive-accounts" className="flex flex-col gap-2 @xl:gap-0">
                  <h2 id="inactive-accounts" className={heading}>
                    Desactivadas
                  </h2>
                  <p className="text-[13px] text-muted-foreground @xl:hidden">No aparecen al registrar. Sus movimientos quedan en el libro.</p>
                  {rows(inactive)}
                </section>
              )}
              <p data-testid="accounts-total" className={cn('hidden items-center px-4 py-3 @xl:grid', COLUMNS)}>
                <span className="text-sm font-semibold">Total</span>
                <b className="text-right font-serif text-lg whitespace-nowrap tabular-nums">{formatPesos(data.total)}</b>
              </p>
            </div>
            {active.every((account) => account.kind === 'CASH') && (
              <p className="rounded-xl border border-dashed border-input p-3 text-sm text-muted-foreground">
                Todavía no hay cuentas digitales activas. Cree una por cada Nequi o cuenta de banco donde llegue plata.
              </p>
            )}
            <p className="text-[13px] text-muted-foreground">
              <span className="hidden @xl:inline">Las desactivadas no aparecen al registrar; sus movimientos quedan en el libro. </span>
              Una cuenta con movimientos no se borra: se desactiva cuando su saldo está en cero.
            </p>
          </div>
        </div>
      )}

      {notice && (
        <Toast key={notice.id} onClose={() => setNotice(null)}>
          {notice.message}
        </Toast>
      )}
    </main>
  );
}
