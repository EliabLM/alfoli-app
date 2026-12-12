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
  today: string;
  funds: readonly Fund[];
  entries: readonly Entry[];
  reconciliations: readonly Reconciliation[];
  lastMinutes: LastMinutes | null;
  recentMinutes: readonly LastMinutes[];
  accounts: readonly MoneyAccount[];
  outflows: readonly Outflow[];
  openings: readonly Outflow[];
};

export type LastMinutes = Pick<Reconciliation, 'id' | 'fortnight' | 'meetingDate'> & {
  sheet: Pick<MinutesSheet, 'summary' | 'control'>;
};

export type LastMeeting = {
  reconciliationId: string;
  fortnight: string;
  meeting: string;
  summary: MinutesSummary;
  differences: { accountId: string; account: string; difference: string; note: string | null }[];
};

export type NextMeeting = {
  fortnight: string;
  skippedWarning: string | null;
  pending: {
    tithes: Cents;
    offerings: Cents;
    total: Cents;
    count: string | null;
  } | null;
  open: { id: string; label: string } | null;
  nextStep: string | null;
};

export type Balances = {
  general: { total: Cents; byAccount: { accountId: string; name: string; balance: Cents }[] };
  funds: { id: string; name: string; balance: Cents }[];
  openingNote: string | null;
};

export type Trend = {
  bars: {
    reconciliationId: string;
    label: string;
    fortnight: string;
    tithes: Cents;
    offerings: Cents;
    total: Cents;
  }[];
};

export type Home = {
  nextMeeting: NextMeeting;
  balances: Balances;
  lastMeeting: LastMeeting | null;
  trend: Trend | null;
};

export const FIRST_STEP = 'Registre los diezmos de la quincena y haga el primer conteo.';

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function countText(tithes: number, offerings: number): string | null {
  const parts = [
    tithes > 0 && `${tithes} ${tithes === 1 ? 'diezmo' : 'diezmos'}`,
    offerings > 0 && `${offerings} ${offerings === 1 ? 'ofrenda' : 'ofrendas'}`,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  const one = tithes + offerings === 1;
  const registered = (tithes > 0 ? 'registrado' : 'registrada') + (one ? '' : 's');
  return `${parts.join(' y ')} ${registered}, aún sin conciliar.`;
}

const pendingIncomes = (entries: readonly Entry[], kind: 'TITHE' | 'OFFERING') =>
  entries.filter((entry) => entry.type === 'INCOME' && incomeKind(entry) === kind).length;

const touches = (entries: readonly Entry[]) =>
  entries.some((entry) => incomeKind(entry) !== 'OTHER' && (entry.type === 'INCOME' || entry.reversedType === 'INCOME'));

export function lastMeetingOf(reconciliations: readonly Reconciliation[]): Reconciliation | null {
  return recentMeetingsOf(reconciliations, 1)[0] ?? null;
}

export const TREND_MEETINGS = 6;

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

const onlyOpeningBalances = ({ entries, outflows, openings }: HomeInput) =>
  entries.length + openings.length > 0 && outflows.length === 0 && entries.every((entry) => entry.type === 'OPENING_BALANCE');

function homeBalances(input: HomeInput, isNew: boolean): Balances {
  const { funds, entries, accounts } = input;
  const general = generalFund(funds);
  const book = ledger(funds, entries, { accounts, fundId: general?.id });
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

function lastMeetingBlock({ id, fortnight, meetingDate, sheet }: LastMinutes): LastMeeting {
  return {
    reconciliationId: id,
    fortnight: capitalized(fortnightName(fortnight)),
    meeting: `Reunión del ${dayLabel(meetingDate)}`,
    summary: sheet.summary,
    differences: (sheet.control?.accounts ?? []).flatMap(({ accountId, name, difference, note }) =>
      difference ? [{ accountId, account: name, difference: differenceLabel(difference), note }] : [],
    ),
  };
}

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const shortDay = (date: string) => {
  const [, month, day] = date.split('-').map(Number);
  return `${day} ${SHORT_MONTHS[month - 1]}`;
};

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

  const isNew = !lastMeetingOf(reconciliations);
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
