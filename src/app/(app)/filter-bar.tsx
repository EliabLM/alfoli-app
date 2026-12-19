'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, Check, ChevronDown, ListFilter, Search, SearchX, X } from 'lucide-react';
import { dateShortcuts, isBackwards, rangeLabel, type DateRange } from '@/domain/date-filters';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Segmented, segmentedItemClassName } from '@/components/ui/segmented';
import { Select } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { countOf, shownOf, type Noun } from './load-more';

type Named = { key: string; label: string };

export type DatesFilter = Named & { type: 'dates'; range: DateRange; today: string; onChange: (range: DateRange) => void };

export type SearchFilter = Named & { type: 'search'; value: string; onChange: (value: string) => void };

export type OptionsFilter = Named & {
  type: 'options';
  options: { value: string; label: string; count?: number }[];
  allCount?: number;
  selected: string[];
  multiple?: boolean;
  direct?: boolean;
  sheet: 'chips' | 'select';
  all?: string;
  onChange: (selected: string[]) => void;
};

export type Filter = DatesFilter | OptionsFilter | SearchFilter;

const pillClass =
  'inline-flex h-9 max-w-64 cursor-pointer items-center gap-1.5 rounded-full border border-input bg-card px-3 text-[13px] font-medium whitespace-nowrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40';
const PILL_ON = 'border-primary bg-accent font-semibold text-accent-foreground';

const BACKWARDS = 'La fecha Desde va después de Hasta. Cámbiela para filtrar.';

const hasDates = ({ range }: DatesFilter) => Boolean(range.from || range.to) && !isBackwards(range);

const choose = (filter: OptionsFilter, value: string): string[] => {
  if (filter.selected.includes(value)) return filter.selected.filter((item) => item !== value);
  if (!filter.multiple) return [value];
  return filter.options.map((option) => option.value).filter((item) => item === value || filter.selected.includes(item));
};

const labelOf = (filter: OptionsFilter, value: string) => filter.options.find((option) => option.value === value)?.label ?? value;

function appliedOf(filters: Filter[]) {
  return filters.flatMap((filter) => {
    if (filter.type === 'dates') {
      return hasDates(filter) ? [{ id: filter.key, label: rangeLabel(filter.range, filter.today), remove: () => filter.onChange({}) }] : [];
    }
    if (filter.type === 'search') {
      const text = filter.value.trim();
      return text ? [{ id: filter.key, label: `«${text}»`, remove: () => filter.onChange('') }] : [];
    }
    return filter.selected.map((value) => ({
      id: `${filter.key}-${value}`,
      label: labelOf(filter, value),
      remove: () => filter.onChange(filter.selected.filter((item) => item !== value)),
    }));
  });
}

function pillText(filter: Filter): { text: string; on: boolean } {
  if (filter.type === 'dates') {
    return hasDates(filter) ? { text: rangeLabel(filter.range, filter.today), on: true } : { text: filter.label, on: false };
  }
  if (filter.type === 'search') return { text: filter.label, on: false };
  const [first, ...rest] = filter.selected;
  if (first === undefined) return { text: filter.label, on: false };
  return { text: rest.length === 0 ? labelOf(filter, first) : `${filter.label} · ${filter.selected.length}`, on: true };
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-input bg-card px-3.5 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
        on && 'border-primary bg-accent font-semibold text-accent-foreground',
      )}
    >
      {children}
    </button>
  );
}

function DateFields({ filter }: { filter: DatesFilter }) {
  const id = useId();
  const { range, onChange } = filter;
  const [draft, setDraft] = useState({ range, from: range.from ?? '', to: range.to ?? '' });
  if (draft.range.from !== range.from || draft.range.to !== range.to) setDraft({ range, from: range.from ?? '', to: range.to ?? '' });
  const backwards = isBackwards(range);
  const change = (side: 'from' | 'to', value: string) => {
    setDraft((current) => ({ ...current, [side]: value }));
    onChange({ ...range, [side]: value || undefined });
  };

  return (
    <div className="flex flex-col gap-3.5">
      <div role="group" aria-label="Atajos de fechas" className="flex flex-wrap gap-2">
        {dateShortcuts(filter.today).map((shortcut) => {
          const on = shortcut.from === range.from && shortcut.to === range.to;
          return (
            <Chip key={shortcut.label} on={on} onClick={() => onChange(on ? {} : { from: shortcut.from, to: shortcut.to })}>
              {shortcut.label}
            </Chip>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        {(['from', 'to'] as const).map((side) => (
          <div key={side} className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor={`${id}-${side}`}>{side === 'from' ? 'Desde' : 'Hasta'}</Label>
            <Input
              id={`${id}-${side}`}
              type="date"
              value={draft[side]}
              aria-invalid={backwards || undefined}
              aria-describedby={backwards ? `${id}-error` : undefined}
              onChange={(event) => change(side, event.target.value)}
              className="px-2.5"
            />
          </div>
        ))}
      </div>
      {backwards && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {BACKWARDS}
        </p>
      )}
    </div>
  );
}

function OptionList({ filter, onPicked }: { filter: OptionsFilter; onPicked: () => void }) {
  return (
    <div className="flex flex-col">
      {filter.multiple && <p className="px-2.5 pb-1 text-xs text-muted-foreground">Puede escoger varios</p>}
      {filter.options.map((option) => {
        const on = filter.selected.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => {
              filter.onChange(choose(filter, option.value));
              if (!filter.multiple) onPicked();
            }}
            className="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-sm outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/40"
          >
            <span
              aria-hidden="true"
              className={cn(
                'flex size-[18px] flex-none items-center justify-center border-[1.5px] border-input',
                filter.multiple ? 'rounded-[5px]' : 'rounded-full',
                on && 'border-primary bg-primary text-primary-foreground',
              )}
            >
              {on && <Check className="size-3" />}
            </span>
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function Pill({ filter }: { filter: Filter }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { text, on } = pillText(filter);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  return (
    <div
      ref={box}
      className="relative"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') close();
      }}
    >
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={on ? `${filter.label}: ${text}` : filter.label}
        onClick={() => setOpen(!open)}
        className={cn(pillClass, on && PILL_ON)}
      >
        {filter.type === 'dates' && <CalendarDays aria-hidden="true" className="size-3.5 flex-none" />}
        <span className="truncate">{text}</span>
        <ChevronDown aria-hidden="true" className="size-3.5 flex-none text-muted-foreground" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={filter.label}
          className={cn(
            'absolute top-[42px] left-0 z-30 rounded-[14px] border border-border bg-popover text-popover-foreground shadow-[var(--shadow)]',
            filter.type === 'dates' ? 'w-[360px] p-4' : 'max-h-[340px] min-w-[230px] overflow-y-auto p-2 whitespace-nowrap',
          )}
        >
          {filter.type === 'dates' && <DateFields filter={filter} />}
          {filter.type === 'options' && <OptionList filter={filter} onPicked={close} />}
        </div>
      )}
    </div>
  );
}

function DirectOptions({ filter }: { filter: OptionsFilter }) {
  return filter.options.map((option) => {
    const on = filter.selected.includes(option.value);
    return (
      <button
        key={option.value}
        type="button"
        aria-pressed={on}
        onClick={() => filter.onChange(choose(filter, option.value))}
        className={cn(pillClass, on && PILL_ON)}
      >
        {option.label}
      </button>
    );
  });
}

function ChoiceList({ filter }: { filter: OptionsFilter }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{filter.label}</Label>
      <Select id={id} value={filter.selected[0] ?? ''} onChange={(event) => filter.onChange(event.target.value ? [event.target.value] : [])}>
        <option value="">{filter.all}</option>
        {filter.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </div>
  );
}

function SheetField({ filter }: { filter: Filter }) {
  const id = useId();
  if (filter.type === 'search') return null;
  if (filter.type === 'options' && filter.sheet === 'select') return <ChoiceList filter={filter} />;
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-2.5">
      <div className="flex items-baseline gap-2">
        <b id={id} className="text-[15px]">
          {filter.label}
        </b>
        {filter.type === 'options' && filter.multiple && !filter.direct && <span className="text-[13px] text-muted-foreground">Puede escoger varios</span>}
      </div>
      {filter.type === 'dates' ? (
        <DateFields filter={filter} />
      ) : (
        <div className="flex flex-wrap gap-2">
          {filter.options.map((option) => (
            <Chip key={option.value} on={filter.selected.includes(option.value)} onClick={() => filter.onChange(choose(filter, option.value))}>
              {option.label}
            </Chip>
          ))}
        </div>
      )}
    </div>
  );
}

function SearchBox({ filter }: { filter: SearchFilter }) {
  const box = useRef<HTMLInputElement>(null);
  return (
    <div className="flex h-12 basis-full items-center gap-2 rounded-lg border border-input bg-card px-3 focus-within:border-primary focus-within:ring-[3px] focus-within:ring-ring/25 md:h-11 md:w-80 md:basis-auto">
      <Search aria-hidden="true" className="size-[18px] flex-none text-muted-foreground" />
      <input
        ref={box}
        type="search"
        value={filter.value}
        onChange={(event) => filter.onChange(event.target.value)}
        placeholder={filter.label}
        aria-label={filter.label}
        autoComplete="off"
        className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
      />
      {filter.value && (
        <button
          type="button"
          aria-label="Borrar búsqueda"
          onClick={() => {
            filter.onChange('');
            box.current?.focus();
          }}
          className="-mr-2 flex size-11 flex-none cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      )}
    </div>
  );
}

function Segments({ filter }: { filter: OptionsFilter }) {
  const segments = [{ value: undefined, label: filter.all, count: filter.allCount }, ...filter.options];
  return (
    <Segmented role="group" aria-label={filter.label} className="flex basis-full md:w-[430px] md:basis-auto">
      {segments.map(({ value, label, count }) => {
        const on = value === filter.selected[0];
        return (
          <button
            key={value ?? ''}
            type="button"
            aria-pressed={on}
            onClick={() => filter.onChange(value ? [value] : [])}
            className={cn(segmentedItemClassName(on), 'flex-auto px-1 text-sm whitespace-nowrap')}
          >
            {count === undefined ? label : `${label} · ${count}`}
          </button>
        );
      })}
    </Segmented>
  );
}

type BarPlace = { inline?: false; groupLabel: string; sheetTitle: string } | { inline: true; groupLabel?: never; sheetTitle?: never };

type BarProps = BarPlace & {
  title: string;
  titleId: string;
  filters: Filter[];
  shown: number;
  total: number;
  noun: Noun;
  waiting: boolean;
  onClear: () => void;
  besideTitle?: ReactNode;
};

export function FilterBar({ title, titleId, inline, groupLabel, sheetTitle, filters, shown, total, noun, waiting, onClear, besideTitle }: BarProps) {
  const [sheet, setSheet] = useState(false);
  const applied = appliedOf(filters);
  const count = applied.length;
  const backwards = filters.some((filter) => filter.type === 'dates' && isBackwards(filter.range));
  const see = backwards
    ? 'Revise las fechas'
    : waiting
      ? `Ver ${noun[1]}`
      : total === 0
        ? 'Sin resultados'
        : `Ver ${countOf(total, noun)}`;

  return (
    <div className="sticky top-0 z-20 -mx-4 flex flex-col gap-1 bg-background px-4 py-1.5 md:static md:mx-0 md:border-b md:border-border md:bg-transparent md:py-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={titleId} className={cn('mr-auto font-sans text-lg font-semibold md:mr-2', inline && 'sr-only md:not-sr-only', besideTitle && 'md:order-1 md:mr-auto')}>
          {title}
        </h2>
        {inline ? (
          filters.map((filter) => {
            if (filter.type === 'search') return <SearchBox key={filter.key} filter={filter} />;
            return filter.type === 'options' && <Segments key={filter.key} filter={filter} />;
          })
        ) : (
          <>
            <div role="group" aria-label={groupLabel} className={cn('hidden flex-wrap gap-2 md:flex', besideTitle && 'md:order-3 md:basis-full')}>
              {filters.map((filter) =>
                filter.type === 'options' && filter.direct ? (
                  <DirectOptions key={filter.key} filter={filter} />
                ) : (
                  <Pill key={filter.key} filter={filter} />
                ),
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              className={cn('px-3.5 md:hidden', count > 0 && 'border-primary bg-accent text-accent-foreground')}
              aria-label={count ? `Filtrar, ${count} ${count === 1 ? 'filtro puesto' : 'filtros puestos'}` : 'Filtrar'}
              onClick={() => setSheet(true)}
            >
              <ListFilter aria-hidden="true" />
              Filtrar
              {count > 0 && (
                <Badge variant="reconciled" aria-hidden="true" className="bg-primary px-1.5 py-0.5 text-primary-foreground tabular-nums">
                  {count}
                </Badge>
              )}
            </Button>
          </>
        )}
        {besideTitle && <div className="hidden md:order-2 md:flex">{besideTitle}</div>}
      </div>
      {count > 0 && (
        <div role="group" aria-label="Filtros puestos" className="flex flex-wrap items-center gap-x-2">
          <span aria-live="polite" className="order-2 mr-auto text-sm text-muted-foreground md:order-1 md:mr-1">
            {waiting ? 'Filtrando…' : shownOf(shown, total, noun)}
          </span>
          <div className="order-1 -mx-4 flex basis-[calc(100%+2rem)] gap-1.5 overflow-x-auto px-4 md:order-2 md:mx-0 md:basis-auto md:flex-wrap md:overflow-visible md:px-0">
            {applied.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-label={`Quitar el filtro ${item.label}`}
                onClick={item.remove}
                className="group inline-flex h-11 flex-none cursor-pointer items-center text-accent-foreground outline-none"
              >
                <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent pr-2.5 pl-3 text-[13px] font-semibold whitespace-nowrap group-focus-visible:ring-[3px] group-focus-visible:ring-ring/40">
                  {item.label}
                  <X aria-hidden="true" className="size-3.5" />
                </span>
              </button>
            ))}
          </div>
          <Button type="button" variant="ghost" size="sm" className="order-3" onClick={onClear}>
            Quitar filtros
          </Button>
        </div>
      )}
      {!inline && (
        <Sheet open={sheet} onOpenChange={setSheet}>
          <SheetContent className="top-auto max-h-[92dvh] rounded-t-2xl">
            <div aria-hidden="true" className="mx-auto mt-2 h-1 w-9 flex-none rounded-full bg-border md:hidden" />
            <SheetHeader closeLabel="Cerrar los filtros" className="flex-row-reverse justify-between pl-5">
              <SheetTitle>{sheetTitle}</SheetTitle>
            </SheetHeader>
            <SheetDescription>Elija qué quiere ver.</SheetDescription>
            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4 md:px-6">
              {filters.map((filter) => (
                <SheetField key={filter.key} filter={filter} />
              ))}
            </div>
            <div className="flex gap-2 border-t border-border p-4">
              <Button type="button" variant="outline" size="lg" disabled={count === 0 && !backwards} onClick={onClear}>
                Quitar filtros
              </Button>
              <Button type="button" size="lg" className="flex-1 px-2" disabled={backwards} onClick={() => setSheet(false)}>
                {see}
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

export function NoResults({ title, onClear, children }: { title: string; onClear: () => void; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-card px-6 py-10 text-center md:rounded-none md:border-0">
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <SearchX aria-hidden="true" className="size-6" />
      </span>
      <b className="text-base">{title}</b>
      <span className="text-sm text-muted-foreground">Los datos siguen ahí: pruebe con otros filtros o quítelos.</span>
      <Button type="button" onClick={onClear}>
        Quitar filtros
      </Button>
      {children}
    </div>
  );
}

export function ListSection({ titleId, children }: { titleId: string; children: ReactNode }) {
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 md:gap-0 md:rounded-xl md:border md:border-border md:bg-card md:text-card-foreground">
      {children}
    </section>
  );
}
