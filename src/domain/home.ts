/**
 * The home page (Inicio) of a church (spec 181): what is next and how the
 * church stands. Pure: no database or framework. It reuses the summary of the
 * fortnight and the rules of the reconciliation; it adds up nothing of its own.
 */

import type { MoneyAccount } from './accounts';
import { fortnightSummary } from './fortnight-summary';
import { fundsOverview, type Outflow } from './fund-ledger';
import type { Fund } from './funds';
import { generalFund, incomeKind, ledger, type Entry } from './ledger';
import type { MinutesSheet, MinutesSummary } from './minutes';
import type { Cents } from './money';
import {
  differenceLabel,
  fortnightName,
  fortnightOf,
  pendingEntries,
  reconciliationName,
  skippedFortnights,
  skippedFortnightWarning,
  type Reconciliation,
} from './reconciliation';
import { dayLabel } from './time';

export type HomeInput = {
  /** The day the home page is read (YYYY-MM-DD), in the church's time zone. */
  today: string;
  funds: readonly Fund[];
  entries: readonly Entry[];
  /** Every reconciliation of the church, open and closed. */
  reconciliations: readonly Reconciliation[];
  /** The minutes of the reconciliation `lastMeetingOf` picks; null when there is none. */
  lastMinutes: LastMinutes | null;
  /** The minutes of the reconciliations `recentMeetingsOf` picks, for the trend; any order. */
  recentMinutes: readonly LastMinutes[];
  /** In the order of the catalog: Efectivo first. */
  accounts: readonly MoneyAccount[];
  /** The outflows of the set-aside funds. */
  outflows: readonly Outflow[];
  /** The opening balances the set-aside funds were created with. */
  openings: readonly Outflow[];
};

/** What the home page reads of the minutes of the last meeting. */
export type LastMinutes = Pick<Reconciliation, 'id' | 'fortnight' | 'meetingDate'> & {
  sheet: Pick<MinutesSheet, 'summary' | 'control'>;
};

/** Última reunión (issue 184). */
export type LastMeeting = {
  reconciliationId: string;
  /** «Quincena del 15 de diciembre». */
  fortnight: string;
  /** «Reunión del 20-dic-2026». */
  meeting: string;
  /** The seven lines on top of its minutes. */
  summary: MinutesSummary;
  /** The accounts that did not square; with none, it squared. */
  differences: { accountId: string; account: string; difference: string; note: string | null }[];
};

/** Para la próxima reunión (issue 182). */
export type NextMeeting = {
  /** «Quincena del 31 de diciembre». */
  fortnight: string;
  skippedWarning: string | null;
  /** The pending tithes and offerings, as the summary of the fortnight adds them up; null when nothing is registered. */
  pending: {
    tithes: Cents;
    offerings: Cents;
    total: Cents;
    /** «12 diezmos y 4 ofrendas registrados, aún sin conciliar.» */
    count: string | null;
  } | null;
  /** The open reconciliation, to go on with it. */
  open: { id: string; label: string } | null;
  /** A new church, with nothing to show yet: what to do first. */
  nextStep: string | null;
};

/** Saldos (issue 183): where the money is today. */
export type Balances = {
  /** The fund General, with what each account holds of it, as the Libro adds it up. */
  general: { total: Cents; byAccount: { accountId: string; name: string; balance: Cents }[] };
  /** The active set-aside funds, in the order of the screen Fondos. */
  funds: { id: string; name: string; balance: Cents }[];
  /** A new church: that these are the balances it started with. */
  openingNote: string | null;
};

/** Tendencia (issue 185): one stacked bar per meeting held, oldest first. */
export type Trend = {
  bars: {
    reconciliationId: string;
    /** «15 nov»: the short label under the bar. */
    label: string;
    /** «Quincena del 15 de noviembre». */
    fortnight: string;
    tithes: Cents;
    offerings: Cents;
    total: Cents;
  }[];
};

export type Home = {
  nextMeeting: NextMeeting;
  balances: Balances;
  /** Null until the church closes its first meeting. */
  lastMeeting: LastMeeting | null;
  /** Null until the church closes its first meeting. */
  trend: Trend | null;
};

export const FIRST_STEP = 'Registre los diezmos de la quincena y haga el primer conteo.';

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** «12 diezmos y 4 ofrendas registrados», in the words of each count; null when there is none. */
function countText(tithes: number, offerings: number): string | null {
  const parts = [
    tithes > 0 && `${tithes} ${tithes === 1 ? 'diezmo' : 'diezmos'}`,
    offerings > 0 && `${offerings} ${offerings === 1 ? 'ofrenda' : 'ofrendas'}`,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  // Masculine as soon as there is a tithe; singular only for one of one kind.
  const one = tithes + offerings === 1;
  const registered = (tithes > 0 ? 'registrado' : 'registrada') + (one ? '' : 's');
  return `${parts.join(' y ')} ${registered}, aún sin conciliar.`;
}

/** The pending incomes of a class: what was registered, not the reversals, which only subtract. */
const pendingIncomes = (entries: readonly Entry[], kind: 'TITHE' | 'OFFERING') =>
  entries.filter((entry) => entry.type === 'INCOME' && incomeKind(entry) === kind).length;

/** The pending entries that touch tithes or offerings, reversals included. */
const touches = (entries: readonly Entry[]) =>
  entries.some((entry) => incomeKind(entry) !== 'OTHER' && (entry.type === 'INCOME' || entry.reversedType === 'INCOME'));

/** The reconciliation of the last meeting: the last closed one, never that of the opening balances. */
export function lastMeetingOf(reconciliations: readonly Reconciliation[]): Reconciliation | null {
  return recentMeetingsOf(reconciliations, 1)[0] ?? null;
}

export const TREND_MEETINGS = 6;

/** The meetings of the trend: the last closed ones, latest first, never that of the opening balances. */
export function recentMeetingsOf(reconciliations: readonly Reconciliation[], count = TREND_MEETINGS): Reconciliation[] {
  return closedLatestFirst(reconciliations)
    .filter((reconciliation) => !reconciliation.opening)
    .slice(0, count);
}

const closedLatestFirst = (reconciliations: readonly Reconciliation[]) =>
  reconciliations
    .filter((reconciliation) => reconciliation.status === 'CLOSED')
    .sort((a, b) => (b.closedAt?.getTime() ?? 0) - (a.closedAt?.getTime() ?? 0));

export const OPENING_NOTE = 'Con los saldos iniciales que cargó.';

/** Nothing but opening balances moves the money, and there is at least one. */
const onlyOpeningBalances = ({ entries, outflows, openings }: HomeInput) =>
  entries.length + openings.length > 0 && outflows.length === 0 && entries.every((entry) => entry.type === 'OPENING_BALANCE');

/** The balances as the Libro and the screen Fondos add them up. */
function homeBalances(input: HomeInput, isNew: boolean): Balances {
  const { funds, entries, accounts } = input;
  const general = generalFund(funds);
  const book = ledger(funds, entries, { accounts, fundId: general?.id });
  // Neither the last movement of each fund nor the deactivated ones are shown here.
  const setAside = fundsOverview({ ...input, reconciliations: [], deactivatedOn: new Map() });
  return {
    general: {
      total: book.total,
      byAccount: book.byAccount.map(({ accountId, name, balance }) => ({ accountId, name, balance })),
    },
    funds: setAside.funds.map(({ id, name, balance }) => ({ id, name, balance })),
    openingNote: isNew && onlyOpeningBalances(input) ? OPENING_NOTE : null,
  };
}

/** The last meeting as its minutes read it: the summary as it is, and only the accounts that differ. */
function lastMeetingBlock({ id, fortnight, meetingDate, sheet }: LastMinutes): LastMeeting {
  return {
    reconciliationId: id,
    fortnight: capitalized(fortnightName(fortnight)),
    meeting: `Reunión del ${dayLabel(meetingDate)}`,
    summary: sheet.summary,
    // An account whose real money was not noted has no difference.
    differences: (sheet.control?.accounts ?? []).flatMap(({ accountId, name, difference, note }) =>
      difference ? [{ accountId, account: name, difference: differenceLabel(difference), note }] : [],
    ),
  };
}

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** 2026-11-15 → «15 nov». */
const shortDay = (date: string) => {
  const [, month, day] = date.split('-').map(Number);
  return `${day} ${SHORT_MONTHS[month - 1]}`;
};

/** One bar per meeting held, oldest first: the quincenas nobody reconciled leave no gap. */
function homeTrend({ reconciliations, recentMinutes }: HomeInput): Trend | null {
  const minutesOf = new Map(recentMinutes.map((minutes) => [minutes.id, minutes]));
  const bars = recentMeetingsOf(reconciliations)
    .flatMap(({ id }) => minutesOf.get(id) ?? [])
    .reverse()
    .map(({ id, fortnight, sheet: { summary } }) => ({
      reconciliationId: id,
      label: shortDay(fortnight),
      fortnight: capitalized(fortnightName(fortnight)),
      tithes: summary.tithes,
      offerings: summary.offerings,
      total: summary.tithes + summary.offerings,
    }));
  return bars.length > 0 ? { bars } : null;
}

export function home(input: HomeInput): Home {
  const { today, funds, entries, reconciliations, lastMinutes } = input;
  const open = reconciliations.find((reconciliation) => reconciliation.status === 'OPEN') ?? null;
  const closed = closedLatestFirst(reconciliations);
  const lastClosed = closed[0] ?? null;

  const summary = fortnightSummary(funds, entries, lastClosed);
  const pending = pendingEntries(entries);
  const registered = touches(pending);

  // A church that has not held a meeting yet: the opening balances are not one.
  const isNew = !lastMeetingOf(reconciliations);
  // The open one, or the one `planOpen` would open today: the same rule, even when that fortnight is already closed.
  const fortnight = open?.fortnight ?? fortnightOf(today);

  return {
    balances: homeBalances(input, isNew),
    lastMeeting: lastMinutes && lastMeetingBlock(lastMinutes),
    trend: homeTrend(input),
    nextMeeting: {
      fortnight: capitalized(fortnightName(fortnight)),
      skippedWarning: skippedFortnightWarning(skippedFortnights(reconciliations, open?.meetingDate ?? today)),
      pending: registered
        ? {
            tithes: summary.tithes,
            offerings: summary.offerings,
            total: summary.fortnight,
            count: countText(pendingIncomes(pending, 'TITHE'), pendingIncomes(pending, 'OFFERING')),
          }
        : null,
      open: open && { id: open.id, label: `Conciliación en curso: ${reconciliationName(open)}` },
      nextStep: isNew && !open && !registered ? FIRST_STEP : null,
    },
  };
}
