import { originalAccounts, type MoneyAccount } from './accounts';
import type { Fund, Rejection } from './funds';
import { accountBalances, generalFund, type Entry } from './ledger';
import { formatPesos, parsePesos, type Cents } from './money';
import { dayLabel, localDate } from './time';

export type ReconciliationStatus = 'OPEN' | 'CLOSED';

export type Reconciliation = {
  id: string;
  status: ReconciliationStatus;
  title: string;
  fortnight: string;
  meetingDate: string;
  openedAt: Date;
  closedAt: Date | null;
  opening?: boolean;
  generalFundOnly?: boolean;
};

export function comparedFund(reconciliation: Pick<Reconciliation, 'generalFundOnly'>, funds: readonly Fund[]): string | undefined {
  return reconciliation.generalFundOnly ? generalFund(funds)?.id : undefined;
}

export type ChurchPerson = { userId: string; name: string; role: 'TREASURER' | 'PASTOR' };

export type Attendee = { userId: string; name: string };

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

export function fortnightOf(meetingDate: string): string {
  const [year, month, day] = meetingDate.split('-').map(Number);
  if (day > 15) return `${year}-${pad(month)}-15`;
  const lastDay = new Date(Date.UTC(year, month - 1, 0));
  return lastDay.toISOString().slice(0, 10);
}

export function fortnightName(fortnight: string): string {
  const [, month, day] = fortnight.split('-').map(Number);
  return `quincena del ${day} de ${MONTHS[month - 1]}`;
}

export const OPENING_TITLE = 'Saldos iniciales';

export function proposedTitle(fortnight: string): string {
  return `Quincena del ${dayLabel(fortnight)}`;
}

export const MAX_TITLE_LENGTH = 80;

function planTitle(input: string, fortnight: string): { ok: true; title: string } | Rejection {
  const title = input.trim();
  if (title.length > MAX_TITLE_LENGTH) return reject(`El título debe tener como máximo ${MAX_TITLE_LENGTH} caracteres.`);
  return { ok: true, title: title || proposedTitle(fortnight) };
}

export function neighbourReconciliations(
  reconciliations: readonly Reconciliation[],
  id: string,
): { previous: Reconciliation | null; next: Reconciliation | null } {
  const closed = reconciliations
    .filter((reconciliation) => reconciliation.status === 'CLOSED')
    .sort((a, b) => a.meetingDate.localeCompare(b.meetingDate) || a.closedAt!.getTime() - b.closedAt!.getTime());
  const at = closed.findIndex((reconciliation) => reconciliation.id === id);
  if (at < 0) return { previous: null, next: null };
  return { previous: closed[at - 1] ?? null, next: closed[at + 1] ?? null };
}

export function followingFortnight(fortnight: string): string {
  const [year, month, day] = fortnight.split('-').map(Number);
  const next = day === 15 ? Date.UTC(year, month, 0) : Date.UTC(year, month, 15);
  return new Date(next).toISOString().slice(0, 10);
}

export function proposedIncomeDate(today: string, openFortnight: string | null, lastClosedFortnight: string | null): string {
  if (openFortnight) return openFortnight;
  const passed = fortnightOf(today);
  return lastClosedFortnight && lastClosedFortnight >= passed ? followingFortnight(passed) : passed;
}

export function skippedFortnights(
  reconciliations: readonly Pick<Reconciliation, 'status' | 'fortnight'>[],
  meetingDate: string,
): string[] {
  const closed = reconciliations.filter((reconciliation) => reconciliation.status === 'CLOSED');
  const last = closed.map((reconciliation) => reconciliation.fortnight).sort().at(-1);
  if (!last) return [];
  const current = fortnightOf(meetingDate);
  const skipped: string[] = [];
  for (let next = followingFortnight(last); next < current; next = followingFortnight(next)) skipped.push(next);
  return skipped;
}

export function skippedFortnightWarning(skipped: readonly string[]): string | null {
  if (skipped.length === 0) return null;
  const the = (fortnight: string) => fortnightName(fortnight).replace('quincena', 'la');
  const first = skipped[0];
  const last = skipped[skipped.length - 1];
  if (skipped.length === 1) return `Quedó sin conciliación la ${fortnightName(first)}.`;
  const many = `Quedaron sin conciliación ${skipped.length} quincenas`;
  return skipped.length === 2 ? `${many}: ${the(first)} y ${the(last)}.` : `${many}, desde ${the(first)} hasta ${the(last)}.`;
}

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

export function openRejection(reconciliation: Pick<Reconciliation, 'status'> | null): Rejection | null {
  if (!reconciliation) return reject('No hay una conciliación abierta.');
  if (reconciliation.status !== 'OPEN') return reject('La conciliación ya está cerrada: no se reabre.');
  return null;
}

export function planDeletion(reconciliation: Pick<Reconciliation, 'status' | 'opening'> | null): { ok: true } | Rejection {
  if (!reconciliation) return reject('La conciliación no existe.');
  if (reconciliation.status !== 'OPEN') return reject('La conciliación ya está cerrada: no se borra.');
  if (reconciliation.opening) return reject('La conciliación de los saldos iniciales no se borra.');
  return { ok: true };
}

export function planOpen(
  reconciliations: readonly Pick<Reconciliation, 'status'>[],
  now: Date,
  title = '',
): { ok: true; reconciliation: Pick<Reconciliation, 'meetingDate' | 'fortnight' | 'title'> } | Rejection {
  if (reconciliations.some((reconciliation) => reconciliation.status === 'OPEN')) {
    return reject('Ya hay una conciliación abierta: hay que cerrarla antes de abrir otra.');
  }
  const meetingDate = localDate(now);
  const fortnight = fortnightOf(meetingDate);
  const planned = planTitle(title, fortnight);
  if (!planned.ok) return planned;
  return { ok: true, reconciliation: { meetingDate, fortnight, title: planned.title } };
}

export function planTitleChange(
  reconciliation: Pick<Reconciliation, 'status' | 'opening' | 'fortnight'> | null,
  input: string,
): { ok: true; title: string } | Rejection {
  const rejection = openRejection(reconciliation);
  if (rejection || !reconciliation) return rejection!;
  if (reconciliation.opening) return reject('La conciliación de saldos iniciales no cambia de nombre.');
  return planTitle(input, reconciliation.fortnight);
}

export function pendingEntries(entries: readonly Entry[]): Entry[] {
  return entries
    .filter((entry) => !entry.reconciliationId)
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.recordedAt.getTime() - b.recordedAt.getTime()));
}

export function balancesDate(entries: readonly Pick<Entry, 'type' | 'date'>[]): string | null {
  const dates = entries.filter((entry) => entry.type === 'OPENING_BALANCE').map((entry) => entry.date);
  return dates.sort().at(-1) ?? null;
}

export const REAL_MONEY_MISSING = 'Antes de cerrar los saldos iniciales, anote la plata real de cada cuenta.';

export function planClose(
  reconciliation: Pick<Reconciliation, 'status' | 'opening' | 'fortnight'> | null,
  entries: readonly Entry[],
  people: readonly ChurchPerson[],
  attendeeIds: readonly string[],
  noted: NotedMoney = {},
  accounts: readonly MoneyAccount[] = [],
  fundId?: string,
):
  | { ok: true; entryIds: string[]; attendeeIds: string[]; attendees: Attendee[]; fortnight: string; balancesDate: string | null }
  | Rejection {
  const rejection = openRejection(reconciliation);
  if (rejection || !reconciliation) return rejection!;
  if (reconciliation.opening && accountDifferences(entries, accounts, noted, fundId).some((line) => line.real === null)) {
    return reject(REAL_MONEY_MISSING);
  }

  const planned = planAttendees(reconciliation, people, attendeeIds);
  if (!planned.ok) return planned;
  const { attendeeIds: attendees, attendees: present } = planned;
  if (attendees.length === 0) return reject('Falta marcar quiénes estuvieron presentes en la reunión.');

  const taken = pendingEntries(entries);
  const date = reconciliation.opening ? balancesDate(taken) : null;
  return {
    ok: true,
    entryIds: taken.map((entry) => entry.id),
    attendeeIds: attendees,
    attendees: present.map(({ userId, name }) => ({ userId, name })),
    fortnight: date ? fortnightOf(date) : reconciliation.fortnight,
    balancesDate: date,
  };
}

export function planAttendees(
  reconciliation: Pick<Reconciliation, 'status'> | null,
  people: readonly ChurchPerson[],
  attendeeIds: readonly string[],
): { ok: true; attendeeIds: string[]; attendees: Attendee[] } | Rejection {
  const rejection = openRejection(reconciliation);
  if (rejection) return rejection;
  const attendees = [...new Set(attendeeIds.map((id) => id.trim()).filter(Boolean))];
  const present = attendees.flatMap((id) => people.filter((person) => person.userId === id));
  if (present.length !== attendees.length) return reject('Uno de los presentes no es de la iglesia.');
  return { ok: true, attendeeIds: attendees, attendees: present.map(({ userId, name }) => ({ userId, name })) };
}

export type RealMoney = { amount: Cents; note: string | null };

export type NotedMoney = Readonly<Record<string, RealMoney | undefined>>;

export type AccountDifference = {
  accountId: string;
  name: string;
  kind: MoneyAccount['kind'];
  active: boolean;
  expected: Cents;
  real: Cents | null;
  difference: Cents | null;
  note: string | null;
};

function compare(account: MoneyAccount, book: ReadonlyMap<string, Cents>, noted: NotedMoney): AccountDifference {
  const { id: accountId, name, kind, active } = account;
  const expected = book.get(accountId) ?? 0n;
  const money = noted[accountId];
  return {
    accountId,
    name,
    kind,
    active,
    expected,
    real: money?.amount ?? null,
    difference: money ? money.amount - expected : null,
    note: money?.note ?? null,
  };
}

export function beforeDistribution(entries: readonly Entry[], reconciliationId: string | null): Entry[] {
  const distributed = (entry: Entry) => entry.type === 'FUND_TRANSFER' || Boolean(entry.distributionLineId);
  return entries.filter((entry) => !distributed(entry) || (entry.reconciliationId ?? null) !== reconciliationId);
}

export function accountDifferences(
  entries: readonly Entry[],
  accounts: readonly MoneyAccount[],
  noted: NotedMoney,
  fundId?: string,
): AccountDifference[] {
  return differencesFrom(comparedBalances(entries, fundId), accounts, noted);
}

export function comparedBalances(entries: readonly Entry[], fundId?: string): Map<string, Cents> {
  return accountBalances(fundId === undefined ? entries : beforeDistribution(entries, null), fundId);
}

export function differencesFrom(book: ReadonlyMap<string, Cents>, accounts: readonly MoneyAccount[], noted: NotedMoney): AccountDifference[] {
  return accounts.filter((account) => account.active || book.get(account.id)).map((account) => compare(account, book, noted));
}

export function closingDifferences(
  atClosing: readonly Entry[],
  accounts: readonly MoneyAccount[],
  noted: NotedMoney,
  compared?: { fundId: string; reconciliationId: string },
): AccountDifference[] {
  const book = compared
    ? accountBalances(beforeDistribution(atClosing, compared.reconciliationId), compared.fundId)
    : accountBalances(atClosing);
  const always = originalAccounts(accounts);
  return accounts
    .filter((account) => always.includes(account) || noted[account.id] || book.get(account.id))
    .map((account) => compare(account, book, noted));
}

export function realMoneySummary(differences: readonly Pick<AccountDifference, 'difference'>[]): string {
  const total = differences.length;
  const square = differences.filter((line) => line.difference === 0n).length;
  const unnoted = differences.filter((line) => line.difference === null).length;
  const differ = total - square - unnoted;
  return [
    total === 1 ? '1 cuenta' : `${total} cuentas`,
    square === 1 ? '1 cuadra' : `${square} cuadran`,
    ...(differ ? [`${differ} con diferencia`] : []),
    ...(unnoted ? [`${unnoted} sin anotar`] : []),
  ].join(' · ');
}

export function differenceLabel(difference: Cents | null): string {
  if (difference === null) return 'Sin anotar';
  if (difference === 0n) return 'Cuadra';
  return difference < 0n ? `Falta ${formatPesos(-difference)}` : `Sobra ${formatPesos(difference)}`;
}

const COUNTED_ACCOUNTS = ['dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'];

export function closingSummary(differences: readonly Pick<AccountDifference, 'name' | 'difference'>[]): { text: string; warns: boolean } {
  if (differences.every((line) => line.difference === null)) return { text: 'No se anotó la plata real', warns: false };
  const off = differences.filter((line) => line.difference !== 0n);
  if (off.length === 0) {
    const count = differences.length;
    return { text: count === 1 ? 'Cuadró en la cuenta' : `Cuadró en las ${COUNTED_ACCOUNTS[count - 2] ?? count} cuentas`, warns: false };
  }
  return {
    text: off.map((line) => `${line.name}: ${differenceLabel(line.difference)}`).join(' · '),
    warns: off.some((line) => line.difference !== null),
  };
}

export function entriesAtClosing(
  entries: readonly Entry[],
  closed: readonly { id: string; closedAt: Date | null }[],
  reconciliationId: string,
): Entry[] {
  const closedAt = new Map(closed.map(({ id, closedAt }) => [id, closedAt?.getTime() ?? Infinity]));
  const until = closedAt.get(reconciliationId) ?? -Infinity;
  return entries.filter((entry) => (closedAt.get(entry.reconciliationId ?? '') ?? Infinity) <= until);
}

export const MAX_NOTE_LENGTH = 500;

export function planRealMoney(
  reconciliation: Pick<Reconciliation, 'status'> | null,
  input: { accountId: string; amount: string; note: string },
  accounts: readonly MoneyAccount[],
  entries: readonly Entry[],
  fundId?: string,
): { ok: true; accountId: string; realMoney: RealMoney } | Rejection {
  const rejection = openRejection(reconciliation);
  if (rejection) return rejection;

  const account = accounts.find((candidate) => candidate.id === input.accountId);
  if (!account) return reject('La cuenta no existe.');
  if (!account.active && !accountBalances(entries, fundId).get(account.id)) {
    return reject(`La cuenta «${account.name}» está desactivada y sin saldo: no hay plata real que anotar.`);
  }
  const amount = parsePesos(input.amount, { allowZero: true });
  if (!amount.ok) return amount;
  const note = input.note.trim().replace(/\s+/g, ' ');
  if (note.length > MAX_NOTE_LENGTH) return reject(`La nota debe tener como máximo ${MAX_NOTE_LENGTH} caracteres.`);

  return { ok: true, accountId: account.id, realMoney: { amount: amount.cents, note: note || null } };
}
