/**
 * The reconciliation (Conciliación) of a church (spec #1, stories 36, 41, 42,
 * 53, 54 and 57; ADR 0002). Pure: no database or framework. The cut is the
 * meeting, not a date: closing takes every pending entry, whatever its date,
 * and the reconciliation is named after the last 15th or end of month already
 * passed on the day of the meeting. A closed one is never reopened.
 */

import type { Rejection } from './funds';
import type { Entry } from './ledger';
import { localDate } from './time';

export type ReconciliationStatus = 'OPEN' | 'CLOSED';

export type Reconciliation = {
  id: string;
  status: ReconciliationStatus;
  /** The name of the reconciliation (Quincena): a 15th or an end of month (YYYY-MM-DD), not a range. */
  fortnight: string;
  /** The day of the meeting with the pastors (YYYY-MM-DD), in the church's time zone. */
  meetingDate: string;
  openedAt: Date;
  closedAt: Date | null;
};

/** Someone with an account in the church, who can be marked present at the meeting. */
export type ChurchPerson = { userId: string; name: string; role: 'TREASURER' | 'PASTOR' };

const MONTHS = [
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

const pad = (value: number) => value.toString().padStart(2, '0');

/**
 * The fortnight a meeting closes: the last 15th or end of month already passed
 * that day. The meeting of 6-dic closes the quincena del 30-nov; one held on
 * the 15th closes the fortnight before, because the 15th has not passed yet.
 */
export function fortnightOf(meetingDate: string): string {
  const [year, month, day] = meetingDate.split('-').map(Number);
  if (day > 15) return `${year}-${pad(month)}-15`;
  // Day 0 of this month is the last day of the month before.
  const lastDay = new Date(Date.UTC(year, month - 1, 0));
  return lastDay.toISOString().slice(0, 10);
}

/** 2026-11-30 → quincena del 30 de noviembre. */
export function fortnightName(fortnight: string): string {
  const [, month, day] = fortnight.split('-').map(Number);
  return `quincena del ${day} de ${MONTHS[month - 1]}`;
}

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

/** Why nothing can be done on this reconciliation, or null if it is open. */
export function openRejection(reconciliation: Pick<Reconciliation, 'status'> | null): Rejection | null {
  if (!reconciliation) return reject('No hay una conciliación abierta.');
  if (reconciliation.status !== 'OPEN') return reject('La conciliación ya está cerrada: no se reabre.');
  return null;
}

/** Opens the reconciliation of the meeting held now. Only one is open at a time. */
export function planOpen(
  reconciliations: readonly Pick<Reconciliation, 'status'>[],
  now: Date,
): { ok: true; reconciliation: Pick<Reconciliation, 'meetingDate' | 'fortnight'> } | Rejection {
  if (reconciliations.some((reconciliation) => reconciliation.status === 'OPEN')) {
    return reject('Ya hay una conciliación abierta: hay que cerrarla antes de abrir otra.');
  }
  const meetingDate = localDate(now);
  return { ok: true, reconciliation: { meetingDate, fortnight: fortnightOf(meetingDate) } };
}

/** The entries no reconciliation has taken yet, oldest real date first. */
export function pendingEntries(entries: readonly Entry[]): Entry[] {
  return entries
    .filter((entry) => !entry.reconciliationId)
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.recordedAt.getTime() - b.recordedAt.getTime()));
}

/**
 * Closes the open reconciliation: it takes every pending entry, whatever its
 * date, and keeps who was present. At least one person, each of the church.
 */
export function planClose(
  reconciliation: Pick<Reconciliation, 'status'> | null,
  entries: readonly Entry[],
  people: readonly ChurchPerson[],
  attendeeIds: readonly string[],
): { ok: true; entryIds: string[]; attendeeIds: string[] } | Rejection {
  const rejection = openRejection(reconciliation);
  if (rejection) return rejection;

  const attendees = [...new Set(attendeeIds.map((id) => id.trim()).filter(Boolean))];
  if (attendees.length === 0) return reject('Falta marcar quiénes estuvieron presentes en la reunión.');
  if (attendees.some((id) => !people.some((person) => person.userId === id))) {
    return reject('Uno de los presentes no es de la iglesia.');
  }

  return { ok: true, entryIds: pendingEntries(entries).map((entry) => entry.id), attendeeIds: attendees };
}
