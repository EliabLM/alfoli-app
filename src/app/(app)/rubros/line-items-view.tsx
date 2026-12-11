'use client';

import { useActionState, useId, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Lock, Plus } from 'lucide-react';
import type { CatalogItem } from '@/domain/catalog';
import type { Fund } from '@/domain/funds';
import { destinationFunds, type LineItem, type LineItemKind, type LineItemType } from '@/domain/line-items';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Segmented, segmentedItemClassName } from '@/components/ui/segmented';
import { Select } from '@/components/ui/select';
import { Toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { INITIAL_FORM_STATE, type FormState } from '../form-state';
import { MORE_HREF } from '../navigation';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
export type LineItemActions = { create: Action; update: Action; change: Action };

// Screen "Rubros" of the Alfolí Design (spec 156): on a phone, a list with the
// form above it; where there is room, one table with the form beside it.

/** The columns of the table: line item, type and what can be done. */
const COLUMNS = '@xl:grid-cols-[minmax(0,1fr)_11rem_13rem] @xl:gap-x-3';

/** What each fixed one is for, in the distribution. */
const FIXED_NOTE: Record<Exclude<LineItemKind, 'REGULAR'>, string> = {
  TITHE_OF_TITHES: 'Fija. Primera línea de cada reparto; la app propone el 10 % de los diezmos.',
  PAYROLL: 'Fija. Una línea por persona; cargo y nombre en el concepto.',
  OTHER_EXPENSES: 'Fija. Para lo puntual; el concepto es obligatorio y no pasa a la plantilla.',
};

const TYPES: { value: LineItemType; label: string }[] = [
  { value: 'PAYMENT', label: 'Pago' },
  { value: 'TRANSFER', label: 'Traslado a un fondo' },
];

const cleaned = (name: string) => name.trim().replace(/\s+/g, ' ');

/** The form of a new line item, or of the one being edited. */
function LineItemForm({
  item,
  funds,
  ministries,
  action,
  onSaved,
  onCancel,
}: {
  item?: LineItem;
  funds: Fund[];
  ministries: CatalogItem[];
  action: Action;
  onSaved: (name: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  // Controlled, so a refused one stays to be corrected (React resets the form after each action).
  const [name, setName] = useState(item?.name ?? '');
  const [type, setType] = useState<LineItemType>(item?.type ?? 'PAYMENT');
  const [ministryId, setMinistryId] = useState(
    item?.ministryId ?? ministries.find((ministry) => ministry.kind === 'ADMINISTRATION')?.id ?? '',
  );
  const [toFundId, setToFundId] = useState(item?.toFundId ?? '');
  const [state, submit, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const next = await action(previous, form);
    if (!next.error) onSaved(cleaned(String(form.get('name'))));
    return next;
  }, INITIAL_FORM_STATE);

  const title = item ? 'Editar rubro' : 'Rubro nuevo';
  const fixed = item?.protected ?? false;
  // What it already has is offered even if it was deactivated since.
  const offeredMinistries = ministries.filter((ministry) => ministry.active || ministry.id === item?.ministryId);
  const destinations = destinationFunds(funds);
  const offeredFunds = funds.filter((fund) => destinations.includes(fund) || fund.id === item?.toFundId);

  return (
    <Card asChild>
      <form action={submit} aria-label={title} noValidate className="flex flex-col gap-3 p-4 lg:p-5">
        <h2 className="text-xl font-semibold">{title}</h2>
        {item && <input type="hidden" name="itemId" value={item.id} />}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>Nombre</Label>
          <Input id={`${id}-name`} name="name" autoComplete="off" autoFocus value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Tipo</legend>
          <Segmented>
            {TYPES.map((option) => (
              <label key={option.value} className={cn(segmentedItemClassName(type === option.value), fixed && 'cursor-default')}>
                <input
                  type="radio"
                  name="type"
                  value={option.value}
                  className="sr-only"
                  disabled={fixed}
                  // Not `checked`: the reset after the action goes back to the default, so the default follows.
                  defaultChecked={type === option.value}
                  onChange={() => setType(option.value)}
                />
                {option.label}
              </label>
            ))}
          </Segmented>
          {fixed && <p className="text-[13px] text-muted-foreground">Es un rubro fijo: su tipo no cambia.</p>}
        </fieldset>
        {type === 'PAYMENT' ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-ministry`}>Ministerio por defecto</Label>
            <Select id={`${id}-ministry`} name="ministryId" value={ministryId} onChange={(event) => setMinistryId(event.target.value)}>
              {offeredMinistries.map((ministry) => (
                <option key={ministry.id} value={ministry.id}>
                  {ministry.name}
                </option>
              ))}
            </Select>
            <p className="text-[13px] text-muted-foreground">Se puede cambiar en cada línea del reparto.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-fund`}>Fondo de destino</Label>
            <Select
              id={`${id}-fund`}
              name="toFundId"
              value={toFundId}
              // The Diezmo de diezmos always goes to its fund.
              disabled={item?.kind === 'TITHE_OF_TITHES'}
              onChange={(event) => setToFundId(event.target.value)}
            >
              <option value="">Elija un fondo</option>
              {offeredFunds.map((fund) => (
                <option key={fund.id} value={fund.id}>
                  {fund.name}
                </option>
              ))}
            </Select>
            <p className="text-[13px] text-muted-foreground">Solo fondos activos; el General no aparece.</p>
          </div>
        )}
        <FormError error={state.error} />
        <div className="flex gap-2">
          <Button type="submit" disabled={pending} className="flex-1">
            {pending ? 'Guardando…' : 'Guardar'}
          </Button>
          <Button variant="outline" type="button" onClick={onCancel}>
            Cancelar
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** One line item. A fixed one is only edited: it is never deactivated or deleted. */
function LineItemRow({
  item,
  typeText,
  canWrite,
  editing,
  action,
  onEdit,
  onChanged,
}: {
  item: LineItem;
  typeText: string;
  canWrite: boolean;
  editing: boolean;
  action: Action;
  onEdit: () => void;
  onChanged: (message: string) => void;
}) {
  const nameId = useId();
  // The message is said from here: a deleted row is gone by the time the action returns.
  const [state, submit, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const next = await action(previous, form);
    const done = { activate: 'Se reactivó', deactivate: 'Se desactivó', delete: 'Se borró' }[String(form.get('operation'))];
    if (!next.error) onChanged(`${done} «${item.name}».`);
    return next;
  }, INITIAL_FORM_STATE);

  return (
    <li
      aria-labelledby={nameId}
      className={cn('grid grid-cols-1 items-center gap-y-2 border-b border-border px-4 py-3.5 last:border-b-0', COLUMNS)}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span id={nameId} className={cn('text-base font-semibold break-words @xl:text-sm', !item.active && 'text-muted-foreground')}>
            {item.name}
          </span>
          {item.protected && (
            <Badge variant="restricted" className="gap-1">
              <Lock aria-hidden="true" className="size-3" />
              Fijo
            </Badge>
          )}
          {!item.active && <Badge variant="unnoted">Desactivado</Badge>}
        </div>
        {item.kind !== 'REGULAR' && <p className="text-[13px] text-muted-foreground">{FIXED_NOTE[item.kind]}</p>}
      </div>
      <div className="min-w-0">
        <Badge variant={item.type === 'TRANSFER' ? 'info' : 'restricted'} className="whitespace-normal break-words">
          {typeText}
        </Badge>
      </div>
      {canWrite && !editing && (
        <form action={submit} className="flex flex-wrap gap-2 @xl:justify-end">
          <input type="hidden" name="itemId" value={item.id} />
          <Button variant="outline" size="sm" type="button" onClick={onEdit}>
            Editar
          </Button>
          {!item.protected && (
            <>
              <Button variant="outline" size="sm" type="submit" name="operation" value={item.active ? 'deactivate' : 'activate'} disabled={pending}>
                {item.active ? 'Desactivar' : 'Reactivar'}
              </Button>
              <Button
                variant="destructive-outline"
                size="sm"
                type="submit"
                name="operation"
                value="delete"
                disabled={pending}
                onClick={(event) => {
                  if (!window.confirm(`¿Borrar el rubro «${item.name}»? Si ya tiene movimientos, solo se puede desactivar.`)) {
                    event.preventDefault();
                  }
                }}
              >
                Borrar
              </Button>
            </>
          )}
        </form>
      )}
      <FormError error={state.error} />
    </li>
  );
}

/** The catalog of line items. The treasurer creates and changes them; a pastor only reads. */
export function LineItemsView({
  items,
  funds,
  ministries,
  canWrite,
  actions,
}: {
  items: LineItem[];
  funds: Fund[];
  ministries: CatalogItem[];
  canWrite: boolean;
  actions: LineItemActions;
}) {
  /** The form open: a new one ('new'), the id of the one being edited, or none. */
  const [open, setOpen] = useState<string>();
  const [notice, setNotice] = useState<{ id: number; message: string } | null>(null);
  const say = (message: string) => setNotice({ id: Date.now(), message });
  const editing = items.find((item) => item.id === open);

  const typeText = (item: LineItem) =>
    item.type === 'TRANSFER'
      ? `Traslado a ${funds.find((fund) => fund.id === item.toFundId)?.name ?? ''}`
      : `Pago · ${ministries.find((ministry) => ministry.id === item.ministryId)?.name ?? ''}`;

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
        <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Rubros</h1>
        <p className="text-sm text-muted-foreground md:text-[15px]">
          Las líneas del reparto. Un rubro es un pago (un gasto, con su ministerio) o un traslado a un fondo.
        </p>
      </header>

      {!canWrite && (
        <Alert variant="info" className="max-w-[760px]">
          Usted ve los rubros en modo de solo lectura.
        </Alert>
      )}

      <div className="flex flex-col gap-4 lg:flex-row-reverse lg:items-start lg:gap-5">
        {canWrite && (
          <div className="flex flex-col lg:w-[300px] lg:flex-none">
            {open === 'new' || editing ? (
              <LineItemForm
                // Another one starts the form again.
                key={open}
                item={editing}
                funds={funds}
                ministries={ministries}
                action={editing ? actions.update : actions.create}
                onCancel={() => setOpen(undefined)}
                onSaved={(name) => {
                  setOpen(undefined);
                  say(editing ? `Se guardó «${name}».` : `Se creó el rubro «${name}».`);
                }}
              />
            ) : (
              <div className="flex flex-col gap-3 lg:rounded-xl lg:border lg:border-border lg:bg-card lg:p-5">
                <h2 className="hidden text-xl font-semibold lg:block">Rubro nuevo</h2>
                <p className="hidden text-sm text-muted-foreground lg:block">
                  Un pago (arriendo, servicios, aseo) o un traslado a un fondo (gabinete infantil, protemplo).
                </p>
                <Button type="button" onClick={() => setOpen('new')} className="gap-1.5">
                  <Plus aria-hidden="true" className="size-4" />
                  Crear rubro
                </Button>
              </div>
            )}
          </div>
        )}
        <div className="@container min-w-0 flex-1">
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div
              aria-hidden="true"
              className={cn('hidden border-b border-border px-4 py-2.5 text-xs font-semibold tracking-[.04em] text-muted-foreground uppercase @xl:grid', COLUMNS)}
            >
              <span>Rubro</span>
              <span>Tipo</span>
            </div>
            <ul>
              {items.map((item) => (
                <LineItemRow
                  key={item.id}
                  item={item}
                  typeText={typeText(item)}
                  canWrite={canWrite}
                  editing={item.id === open}
                  action={actions.change}
                  onEdit={() => setOpen(item.id)}
                  onChanged={say}
                />
              ))}
            </ul>
          </div>
        </div>
      </div>

      {notice && (
        <Toast key={notice.id} onClose={() => setNotice(null)}>
          {notice.message}
        </Toast>
      )}
    </main>
  );
}
