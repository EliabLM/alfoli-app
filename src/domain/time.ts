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
