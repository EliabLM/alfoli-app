/**
 * The reconciliation (Conciliación) of a church (spec #1, stories 36, 41, 42,
 * 43, 47 to 49, 53, 54 and 57; ADR 0002). Pure: no database or framework. The cut is the
 * meeting, not a date: closing takes every pending entry, whatever its date,
 * and the reconciliation is named after the last 15th or end of month already
 * passed on the day of the meeting. A closed one is never reopened.
 */

import { originalAccounts, type MoneyAccount } from "./accounts";
import type { Fund, Rejection } from "./funds";
import { accountBalances, generalFund, type Entry } from "./ledger";
import { formatPesos, parsePesos, type Cents } from "./money";
import { localDate } from "./time";

export type ReconciliationStatus = "OPEN" | "CLOSED";

export type Reconciliation = {
  id: string;
  status: ReconciliationStatus;
  /** The name of the reconciliation (Quincena): a 15th or an end of month (YYYY-MM-DD), not a range. */
  fortnight: string;
  /** The day of the meeting with the pastors (YYYY-MM-DD), in the church's time zone. */
  meetingDate: string;
  openedAt: Date;
  closedAt: Date | null;
  /** The first one, of the opening balances (story 21). */
  opening?: boolean;
  /**
   * The real money is compared with the fund General only (issue 173): every
   * one since then. One closed before counted every fund, and keeps its figures.
   */
  generalFundOnly?: boolean;
};

/** The fund whose money a reconciliation compares with the real money: the General, or every fund (undefined) in one closed before. */
export function comparedFund(
  reconciliation: Pick<Reconciliation, "generalFundOnly">,
  funds: readonly Fund[],
): string | undefined {
  return reconciliation.generalFundOnly ? generalFund(funds)?.id : undefined;
}

/** Someone with an account in the church, who can be marked present at the meeting. */
export type ChurchPerson = {
  userId: string;
  name: string;
  role: "TREASURER" | "PASTOR";
};

/** Someone present at the meeting, with the name they had when it closed: the minutes keep it (spec #79, story 20). */
export type Attendee = { userId: string; name: string };

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const pad = (value: number) => value.toString().padStart(2, "0");

/**
 * The fortnight a meeting closes: the last 15th or end of month already passed
 * that day. The meeting of 6-dic closes the quincena del 30-nov; one held on
 * the 15th closes the fortnight before, because the 15th has not passed yet.
 */
export function fortnightOf(meetingDate: string): string {
  const [year, month, day] = meetingDate.split("-").map(Number);
  if (day > 15) return `${year}-${pad(month)}-15`;
  // Day 0 of this month is the last day of the month before.
  const lastDay = new Date(Date.UTC(year, month - 1, 0));
  return lastDay.toISOString().slice(0, 10);
}

/** 2026-11-30 → quincena del 30 de noviembre. */
export function fortnightName(fortnight: string): string {
  const [, month, day] = fortnight.split("-").map(Number);
  return `quincena del ${day} de ${MONTHS[month - 1]}`;
}

/** How the screens call a reconciliation: the first one by what it holds, the rest by their fortnight. */
export function reconciliationName({
  opening,
  fortnight,
}: Pick<Reconciliation, "opening" | "fortnight">): string {
  return opening ? "saldos iniciales" : fortnightName(fortnight);
}

/**
 * The closed reconciliations held right before and right after a closed one
 * (spec 175): by the day of the meeting and, on the same day, by when they
 * closed. The open one is never one of them.
 */
export function neighbourReconciliations(
  reconciliations: readonly Reconciliation[],
  id: string,
): { previous: Reconciliation | null; next: Reconciliation | null } {
  const closed = reconciliations
    .filter((reconciliation) => reconciliation.status === "CLOSED")
    .sort(
      (a, b) =>
        a.meetingDate.localeCompare(b.meetingDate) ||
        a.closedAt!.getTime() - b.closedAt!.getTime(),
    );
  const at = closed.findIndex((reconciliation) => reconciliation.id === id);
  if (at < 0) return { previous: null, next: null };
  return { previous: closed[at - 1] ?? null, next: closed[at + 1] ?? null };
}

/** The 15th or end of month that follows a fortnight: the first one a meeting after it can close. */
function followingFortnight(fortnight: string): string {
  const [year, month, day] = fortnight.split("-").map(Number);
  // `Date` months start at 0, so `month` is the next one: its 15th, or day 0 for the end of this one.
  const next =
    day === 15 ? Date.UTC(year, month, 0) : Date.UTC(year, month, 15);
  return new Date(next).toISOString().slice(0, 10);
}

/**
 * The date a new income proposes (spec 113, stories 21 to 23): that of the
 * fortnight the next meeting will close, as the paper book writes it. With a
 * reconciliation open, its fortnight. Without one, the last 15th or end of
 * month passed, or the next one if that one is already closed.
 */
export function proposedIncomeDate(
  today: string,
  openFortnight: string | null,
  lastClosedFortnight: string | null,
): string {
  if (openFortnight) return openFortnight;
  const passed = fortnightOf(today);
  return lastClosedFortnight && lastClosedFortnight >= passed
    ? followingFortnight(passed)
    : passed;
}

/**
 * The fortnights left without a reconciliation (story 43): those after the
 * last one closed and before the one a meeting held on `meetingDate` closes.
 * None before the first reconciliation. It never blocks anything.
 */
export function skippedFortnights(
  reconciliations: readonly Pick<Reconciliation, "status" | "fortnight">[],
  meetingDate: string,
): string[] {
  const closed = reconciliations.filter(
    (reconciliation) => reconciliation.status === "CLOSED",
  );
  const last = closed
    .map((reconciliation) => reconciliation.fortnight)
    .sort()
    .at(-1);
  if (!last) return [];
  const current = fortnightOf(meetingDate);
  const skipped: string[] = [];
  for (
    let next = followingFortnight(last);
    next < current;
    next = followingFortnight(next)
  )
    skipped.push(next);
  return skipped;
}

/** The warning (Aviso) of the skipped fortnights, or null when there is none. */
export function skippedFortnightWarning(
  skipped: readonly string[],
): string | null {
  if (skipped.length === 0) return null;
  const the = (fortnight: string) =>
    fortnightName(fortnight).replace("quincena", "la");
  const first = skipped[0];
  const last = skipped[skipped.length - 1];
  if (skipped.length === 1)
    return `Quedó sin conciliación la ${fortnightName(first)}.`;
  const many = `Quedaron sin conciliación ${skipped.length} quincenas`;
  return skipped.length === 2
    ? `${many}: ${the(first)} y ${the(last)}.`
    : `${many}, desde ${the(first)} hasta ${the(last)}.`;
}

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

/** Why nothing can be done on this reconciliation, or null if it is open. */
export function openRejection(
  reconciliation: Pick<Reconciliation, "status"> | null,
): Rejection | null {
  if (!reconciliation) return reject("No hay una conciliación abierta.");
  if (reconciliation.status !== "OPEN")
    return reject("La conciliación ya está cerrada: no se reabre.");
  return null;
}

/** Opens the reconciliation of the meeting held now. Only one is open at a time. */
export function planOpen(
  reconciliations: readonly Pick<Reconciliation, "status">[],
  now: Date,
):
  | {
      ok: true;
      reconciliation: Pick<Reconciliation, "meetingDate" | "fortnight">;
    }
  | Rejection {
  if (
    reconciliations.some((reconciliation) => reconciliation.status === "OPEN")
  ) {
    return reject(
      "Ya hay una conciliación abierta: hay que cerrarla antes de abrir otra.",
    );
  }
  const meetingDate = localDate(now);
  return {
    ok: true,
    reconciliation: { meetingDate, fortnight: fortnightOf(meetingDate) },
  };
}

/** The entries no reconciliation has taken yet, oldest real date first. */
export function pendingEntries(entries: readonly Entry[]): Entry[] {
  return entries
    .filter((entry) => !entry.reconciliationId)
    .sort((a, b) =>
      a.date !== b.date
        ? a.date < b.date
          ? -1
          : 1
        : a.recordedAt.getTime() - b.recordedAt.getTime(),
    );
}

/** The date of the opening balances among the entries (the latest, if they differ); null if there are none. */
export function balancesDate(
  entries: readonly Pick<Entry, "type" | "date">[],
): string | null {
  const dates = entries
    .filter((entry) => entry.type === "OPENING_BALANCE")
    .map((entry) => entry.date);
  return dates.sort().at(-1) ?? null;
}

export const REAL_MONEY_MISSING =
  "Antes de cerrar los saldos iniciales, anote la plata real de cada cuenta.";

/**
 * Closes the open reconciliation: it takes every pending entry, whatever its
 * date, and keeps who was present. At least one person, each of the church.
 * The opening one also needs the real money of every account (story 20): it is
 * the only moment to note how far the book starts from it.
 *
 * The opening one is also renamed here: it takes the fortnight of the date of
 * the balances (the last meeting on paper), not of the day they were loaded, so
 * that the skipped fortnights are counted from there.
 */
export function planClose(
  reconciliation: Pick<
    Reconciliation,
    "status" | "opening" | "fortnight"
  > | null,
  entries: readonly Entry[],
  people: readonly ChurchPerson[],
  attendeeIds: readonly string[],
  noted: NotedMoney = {},
  accounts: readonly MoneyAccount[] = [],
  fundId?: string,
):
  | {
      ok: true;
      entryIds: string[];
      attendeeIds: string[];
      attendees: Attendee[];
      fortnight: string;
      balancesDate: string | null;
    }
  | Rejection {
  const rejection = openRejection(reconciliation);
  if (rejection || !reconciliation) return rejection!;
  if (
    reconciliation.opening &&
    accountDifferences(entries, accounts, noted, fundId).some(
      (line) => line.real === null,
    )
  ) {
    return reject(REAL_MONEY_MISSING);
  }

  const attendees = [
    ...new Set(attendeeIds.map((id) => id.trim()).filter(Boolean)),
  ];
  if (attendees.length === 0)
    return reject("Falta marcar quiénes estuvieron presentes en la reunión.");
  const present = attendees.flatMap((id) =>
    people.filter((person) => person.userId === id),
  );
  if (present.length !== attendees.length)
    return reject("Uno de los presentes no es de la iglesia.");

  const taken = pendingEntries(entries);
  const date = reconciliation.opening ? balancesDate(taken) : null;
  return {
    ok: true,
    entryIds: taken.map((entry) => entry.id),
    attendeeIds: attendees,
    // A copy of the name, so the minutes do not change if someone changes theirs later.
    attendees: present.map(({ userId, name }) => ({ userId, name })),
    fortnight: date ? fortnightOf(date) : reconciliation.fortnight,
    balancesDate: date,
  };
}

/** The real money (plata real) of one account, as counted at the meeting, and why it differs from the book. */
export type RealMoney = { amount: Cents; note: string | null };

/** What has been noted in a reconciliation, by account id; an account not noted yet is not there. */
export type NotedMoney = Readonly<Record<string, RealMoney | undefined>>;

export type AccountDifference = {
  accountId: string;
  name: string;
  kind: MoneyAccount["kind"];
  active: boolean;
  /** What the book says there is in the account. */
  expected: Cents;
  real: Cents | null;
  /** Real money minus book: negative is missing, positive is extra. Null while nothing is noted. */
  difference: Cents | null;
  note: string | null;
};

function compare(
  account: MoneyAccount,
  book: Map<string, Cents>,
  noted: NotedMoney,
): AccountDifference {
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

/**
 * The book a meeting compares with the real money of one fund (issue 173):
 * without the transfers between funds the meeting takes, its distribution.
 * The pastors count the money before it is set apart, and it leaves the
 * accounts of the General with the closing: the next meeting no longer counts
 * it. `reconciliationId` is the meeting's, or null for the pending entries of
 * the open one.
 */
export function beforeDistribution(
  entries: readonly Entry[],
  reconciliationId: string | null,
): Entry[] {
  return entries.filter(
    (entry) =>
      entry.type !== "FUND_TRANSFER" ||
      (entry.reconciliationId ?? null) !== reconciliationId,
  );
}

/**
 * Compares, account by account, the book with the real money (stories 47 and
 * 48; spec 155): every active account, and a deactivated one while it has a
 * balance. The book counts every entry given: reconciled ones and pending ones,
 * as that money is already where the pastors or the account hold it. With a
 * fund, only its money, before the distribution of the meeting.
 */
export function accountDifferences(
  entries: readonly Entry[],
  accounts: readonly MoneyAccount[],
  noted: NotedMoney,
  fundId?: string,
): AccountDifference[] {
  const book = accountBalances(
    fundId === undefined ? entries : beforeDistribution(entries, null),
    fundId,
  );
  return accounts
    .filter((account) => account.active || book.get(account.id))
    .map((account) => compare(account, book, noted));
}

/**
 * The same of a closed reconciliation, from the book as it was at its closing.
 * Whether an account is active today does not count: it shows Efectivo and the
 * first digital account, and any other that had money noted or a balance then.
 * So an account created or deactivated later does not change a closed one.
 */
export function closingDifferences(
  atClosing: readonly Entry[],
  accounts: readonly MoneyAccount[],
  noted: NotedMoney,
  /** With a fund, only its money, before the distribution of the reconciliation with this id: what the meeting saw. */
  compared?: { fundId: string; reconciliationId: string },
): AccountDifference[] {
  const book = compared
    ? accountBalances(
        beforeDistribution(atClosing, compared.reconciliationId),
        compared.fundId,
      )
    : accountBalances(atClosing);
  const always = originalAccounts(accounts);
  return accounts
    .filter(
      (account) =>
        always.includes(account) || noted[account.id] || book.get(account.id),
    )
    .map((account) => compare(account, book, noted));
}

/** The line above the accounts: «3 cuentas · 1 cuadra · 1 con diferencia · 1 sin anotar». */
export function realMoneySummary(
  differences: readonly Pick<AccountDifference, "difference">[],
): string {
  const total = differences.length;
  const square = differences.filter((line) => line.difference === 0n).length;
  const unnoted = differences.filter((line) => line.difference === null).length;
  const differ = total - square - unnoted;
  return [
    total === 1 ? "1 cuenta" : `${total} cuentas`,
    square === 1 ? "1 cuadra" : `${square} cuadran`,
    ...(differ ? [`${differ} con diferencia`] : []),
    ...(unnoted ? [`${unnoted} sin anotar`] : []),
  ].join(" · ");
}

/** A difference in words: whether money is missing, is extra or squares. */
export function differenceLabel(difference: Cents | null): string {
  if (difference === null) return "Sin anotar";
  if (difference === 0n) return "Cuadra";
  return difference < 0n
    ? `Falta ${formatPesos(-difference)}`
    : `Sobra ${formatPesos(difference)}`;
}

/**
 * The book as it stood when a closed reconciliation closed: the entries taken
 * by it and by the ones closed before. Each closing takes everything pending
 * and what it takes never changes, so the balance of then is added up again
 * instead of stored.
 */
export function entriesAtClosing(
  entries: readonly Entry[],
  closed: readonly { id: string; closedAt: Date | null }[],
  reconciliationId: string,
): Entry[] {
  const closedAt = new Map(
    closed.map(({ id, closedAt }) => [id, closedAt?.getTime() ?? Infinity]),
  );
  const until = closedAt.get(reconciliationId) ?? -Infinity;
  return entries.filter(
    (entry) =>
      (closedAt.get(entry.reconciliationId ?? "") ?? Infinity) <= until,
  );
}

export const MAX_NOTE_LENGTH = 500;

/**
 * The real money of one account in the open reconciliation, with the note that
 * explains its difference (story 49). The note is optional: a difference never
 * keeps the reconciliation from closing.
 */
export function planRealMoney(
  reconciliation: Pick<Reconciliation, "status"> | null,
  input: { accountId: string; amount: string; note: string },
  accounts: readonly MoneyAccount[],
  entries: readonly Entry[],
  fundId?: string,
): { ok: true; accountId: string; realMoney: RealMoney } | Rejection {
  const rejection = openRejection(reconciliation);
  if (rejection) return rejection;

  // The accounts come from the church of the user: one of another church is not there.
  const account = accounts.find(
    (candidate) => candidate.id === input.accountId,
  );
  if (!account) return reject("La cuenta no existe.");
  if (!account.active && !accountBalances(entries, fundId).get(account.id)) {
    return reject(
      `La cuenta «${account.name}» está desactivada y sin saldo: no hay plata real que anotar.`,
    );
  }
  const amount = parsePesos(input.amount, { allowZero: true });
  if (!amount.ok) return amount;
  const note = input.note.trim().replace(/\s+/g, " ");
  if (note.length > MAX_NOTE_LENGTH)
    return reject(
      `La nota debe tener como máximo ${MAX_NOTE_LENGTH} caracteres.`,
    );

  return {
    ok: true,
    accountId: account.id,
    realMoney: { amount: amount.cents, note: note || null },
  };
}
