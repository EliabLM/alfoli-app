'use client';

import { useId, useState } from 'react';
import { ListFilter } from 'lucide-react';
import type { EntryStatus, FilterOptions, LedgerFilters } from '@/domain/ledger-filters';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { PillSelect, Select } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';

const STATUS_LABEL: Record<EntryStatus, string> = { PENDING: 'Pendientes', RECONCILED: 'Conciliados' };

type Props = {
  options: FilterOptions;
  filters: LedgerFilters;
  onChange: (filters: LedgerFilters) => void;
};

/** The six filters of the book (story 31), as both screens draw them. */
function fields({ options, filters }: Props) {
  const named = (items: FilterOptions['funds']) => items.map((item) => ({ value: item.id, label: item.name }));
  return [
    { key: 'fundId', name: 'Fondo', all: 'Todos los fondos', value: filters.fundId, choices: named(options.funds) },
    {
      key: 'accountId',
      name: 'Cuenta',
      all: 'Todas las cuentas',
      value: filters.accountId,
      // A deactivated one is offered too, saying so: its entries stay in the book.
      choices: options.accounts.map((account) => ({ value: account.id, label: account.active ? account.name : `${account.name} (desactivada)` })),
    },
    { key: 'ministryId', name: 'Ministerio', all: 'Todos los ministerios', value: filters.ministryId, choices: named(options.ministries) },
    { key: 'lineItemId', name: 'Rubro', all: 'Todos los rubros', value: filters.lineItemId, choices: named(options.lineItems) },
    { key: 'memberId', name: 'Miembro', all: 'Todos los miembros', value: filters.memberId, choices: named(options.members) },
    {
      key: 'status',
      name: 'Estado',
      all: 'Pendientes y conciliados',
      value: filters.status,
      choices: (Object.keys(STATUS_LABEL) as EntryStatus[]).map((status) => ({ value: status, label: STATUS_LABEL[status] })),
    },
  ] as const;
}

type Field = ReturnType<typeof fields>[number];

const choicesOf = (field: Field) => (
  <>
    <option value="">{field.all}</option>
    {field.choices.map((choice) => (
      <option key={choice.value} value={choice.value}>
        {choice.label}
      </option>
    ))}
  </>
);

const withValue = (filters: LedgerFilters, key: Field['key'], value: string): LedgerFilters => ({
  ...filters,
  [key]: value || undefined,
});

/** Desktop: the pills next to "Movimientos". */
export function FilterPills(props: Props) {
  return (
    <div role="group" aria-label="Filtros del libro" className="flex flex-wrap gap-2">
      {fields(props).map((field) => (
        <PillSelect
          key={field.key}
          aria-label={field.name}
          active={Boolean(field.value)}
          value={field.value ?? ''}
          onChange={(event) => props.onChange(withValue(props.filters, field.key, event.target.value))}
        >
          {choicesOf(field)}
        </PillSelect>
      ))}
    </div>
  );
}

const movements = (count: number) => (count === 1 ? '1 movimiento' : `${count} movimientos`);

/** Phone: the button of the header and the panel it opens. The list changes as each one is picked. */
export function FilterSheet({ shown, ...props }: Props & { shown: number }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const active = Object.values(props.filters).filter(Boolean).length;
  return (
    <>
      <Button
        variant="outline"
        size="icon"
        className="relative self-center md:hidden"
        aria-label={active ? `Filtrar el libro (${active} en uso)` : 'Filtrar el libro'}
        onClick={() => setOpen(true)}
      >
        <ListFilter aria-hidden="true" />
        {active > 0 && (
          <Badge variant="reconciled" aria-hidden="true" className="absolute -top-2 -right-2 px-1.5 py-0.5">
            {active}
          </Badge>
        )}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetHeader closeLabel="Cerrar los filtros">
            <SheetTitle>Filtrar el libro</SheetTitle>
          </SheetHeader>
          <SheetDescription>Elija qué movimientos quiere ver.</SheetDescription>
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 md:px-6">
            {fields(props).map((field) => (
              <div key={field.key} className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-${field.key}`}>{field.name}</Label>
                <Select
                  id={`${id}-${field.key}`}
                  value={field.value ?? ''}
                  onChange={(event) => props.onChange(withValue(props.filters, field.key, event.target.value))}
                >
                  {choicesOf(field)}
                </Select>
              </div>
            ))}
          </div>
          <div className="flex gap-2 border-t border-border p-4">
            <Button variant="outline" size="lg" disabled={active === 0} onClick={() => props.onChange({})}>
              Quitar filtros
            </Button>
            <Button size="lg" className="flex-1" onClick={() => setOpen(false)}>
              Ver {movements(shown)}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** What the filters left, above the list, with the way back to the whole book. */
export function FilterSummary({ shown, total, onClear }: { shown: number; total: number; onClear: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <p aria-live="polite" className="text-sm text-muted-foreground">
        <strong className="font-semibold text-foreground">
          {shown} de {movements(total)}
        </strong>
        . El saldo de cada línea es el del libro completo.
      </p>
      <Button variant="ghost" size="sm" onClick={onClear}>
        Quitar filtros
      </Button>
    </div>
  );
}
