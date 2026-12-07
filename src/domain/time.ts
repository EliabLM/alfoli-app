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
