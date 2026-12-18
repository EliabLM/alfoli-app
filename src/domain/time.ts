export const CHURCH_TIME_ZONE = 'America/Bogota';

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: CHURCH_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function localDate(instant: Date): string {
  return dateFormat.format(instant);
}

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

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

export function clockLabel(instant: Date): string {
  const parts = Object.fromEntries(clockFormat.formatToParts(instant).map((part) => [part.type, part.value]));
  const hour = Number(parts.hour) % 24;
  return `${hour % 12 || 12}:${parts.minute} ${hour < 12 ? 'a. m.' : 'p. m.'}`;
}

export function relativeDay(date: string, today: string): string {
  return date === today ? `Hoy, ${dayLabel(date)}` : dayLabel(date);
}

export function dayHeading(date: string, today: string): string {
  const label = dayLabel(date).toLocaleUpperCase('es');
  return date === today ? `HOY · ${label}` : label;
}

export function startOfDay(date: string): Date {
  return new Date(`${date}T00:00:00-05:00`);
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function longDayLabel(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day} de ${MONTHS[month - 1]} de ${year}`;
}
