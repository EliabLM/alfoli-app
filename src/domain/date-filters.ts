import type { QueryParams } from './query-filters';
import { followingFortnight, fortnightOf } from './reconciliation';
import { dayLabel, startOfDay } from './time';

export type DateRange = { from?: string; to?: string };

export type DateShortcut = { label: string; from: string; to: string };

const isDay = (value: string) =>
  /^(?!0000|9999)\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

export function readDateRange(params: QueryParams): DateRange {
  const day = (name: string) => {
    const value = params.get(name);
    return value && isDay(value) ? value : undefined;
  };
  const [from, to] = [day('desde'), day('hasta')];
  return { ...(from && { from }), ...(to && { to }) };
}

export function dateRangeQuery({ from, to }: DateRange): { desde?: string; hasta?: string } {
  return { desde: from, hasta: to };
}

export function isBackwards({ from, to }: DateRange): boolean {
  return Boolean(from && to && from > to);
}

export function activeRange(range: DateRange): DateRange {
  return isBackwards(range) ? {} : range;
}

const nextDay = (date: string) => {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
};

export function instantRange(range: DateRange): { gte?: Date; lt?: Date } {
  const { from, to } = activeRange(range);
  return { ...(from && { gte: startOfDay(from) }), ...(to && { lt: startOfDay(nextDay(to)) }) };
}

const firstDayOfFortnight = (lastDay: string) => `${lastDay.slice(0, 8)}${lastDay.endsWith('-15') ? '01' : '16'}`;

export function touchesFortnight(range: DateRange, fortnight: string): boolean {
  const { from, to } = activeRange(range);
  return (!from || fortnight >= from) && (!to || firstDayOfFortnight(fortnight) <= to);
}

export function dateShortcuts(today: string): DateShortcut[] {
  const previous = fortnightOf(today);
  const current = followingFortnight(previous);
  const [year, month] = today.split('-').map(Number);
  const halves = (label: string, lastDay: string) => ({ label, from: firstDayOfFortnight(lastDay), to: lastDay });
  return [
    halves('Esta quincena', current),
    halves('Quincena anterior', previous),
    { label: 'Este mes', from: `${today.slice(0, 8)}01`, to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) },
    { label: 'Este año', from: `${year}-01-01`, to: `${year}-12-31` },
  ];
}

const written = (date: string, withYear = true) => {
  const [day, month, year] = dayLabel(date).split('-');
  return withYear ? `${day} ${month} ${year}` : `${day} ${month}`;
};

export function rangeLabel(range: DateRange, today: string): string {
  const { from, to } = range;
  const shortcut = dateShortcuts(today).find((item) => item.from === from && item.to === to);
  if (shortcut) return shortcut.label;
  if (!from) return to ? `Hasta ${written(to)}` : '';
  if (!to) return `Desde ${written(from)}`;
  if (from === to) return written(from);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${written(to)}`;
  return `${written(from, from.slice(0, 4) !== to.slice(0, 4))} – ${written(to)}`;
}

const LONG_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const inFull = (date: string, withYear = true) => {
  const [year, month, day] = date.split('-').map(Number);
  return `${day} de ${LONG_MONTHS[month - 1]}${withYear ? ` de ${year}` : ''}`;
};

export function rangeTitle({ from, to }: DateRange): string {
  if (!from) return to ? `Hasta el ${inFull(to)}` : '';
  if (!to) return `Desde el ${inFull(from)}`;
  if (from === to) return inFull(from);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))} al ${inFull(to)}`;
  return `${inFull(from, from.slice(0, 4) !== to.slice(0, 4))} al ${inFull(to)}`;
}
