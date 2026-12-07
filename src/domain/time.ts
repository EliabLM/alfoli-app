/** Every church of v1 keeps its books in Colombian time. */
export const CHURCH_TIME_ZONE = 'America/Bogota';

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: CHURCH_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Calendar date (YYYY-MM-DD) of an instant in the church's time zone. */
export function localDate(instant: Date): string {
  return dateFormat.format(instant);
}

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** 2026-12-06 → 6-dic-2026, as the Design writes dates in lists. */
export function dayLabel(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day}-${SHORT_MONTHS[month - 1]}-${year}`;
}

const clockFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: CHURCH_TIME_ZONE,
  hour: 'numeric',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** 10:42 a. m., 7:15 p. m.: the time of an instant in the church's time zone, as the Design writes it. */
export function clockLabel(instant: Date): string {
  const parts = Object.fromEntries(clockFormat.formatToParts(instant).map((part) => [part.type, part.value]));
  const hour = Number(parts.hour) % 24;
  return `${hour % 12 || 12}:${parts.minute} ${hour < 12 ? 'a. m.' : 'p. m.'}`;
}

/** «Hoy, 13-dic-2026» for today, the plain date for any other day. Both are YYYY-MM-DD. */
export function relativeDay(date: string, today: string): string {
  return date === today ? `Hoy, ${dayLabel(date)}` : dayLabel(date);
}

/** The heading of a day in a list: «HOY · 13-DIC-2026», «5-DIC-2026». */
export function dayHeading(date: string, today: string): string {
  const label = dayLabel(date).toLocaleUpperCase('es');
  return date === today ? `HOY · ${label}` : label;
}
