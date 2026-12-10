/**
 * The home page (Inicio) of a church (spec 181): what is next and how the
 * church stands. Pure: no database or framework. It reuses the summary of the
 * fortnight and the rules of the reconciliation; it adds up nothing of its own.
 */

import { fortnightSummary } from './fortnight-summary';
import type { Fund } from './funds';
import type { Entry } from './ledger';
import type { Cents } from './money';
import {
  fortnightName,
  fortnightOf,
  pendingEntries,
  reconciliationName,
  skippedFortnights,
  skippedFortnightWarning,
  type Reconciliation,
} from './reconciliation';

export type HomeInput = {
  /** The day the home page is read (YYYY-MM-DD), in the church's time zone. */
  today: string;
  funds: readonly Fund[];
  entries: readonly Entry[];
  /** Every reconciliation of the church, open and closed. */
  reconciliations: readonly Reconciliation[];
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

export type Home = { nextMeeting: NextMeeting };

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

/** The pending incomes of a fund: what was registered, not the reversals, which only subtract. */
const pendingIncomes = (entries: readonly Entry[], fund: Fund | undefined) =>
  fund ? entries.filter((entry) => entry.type === 'INCOME' && entry.fundId === fund.id).length : 0;

/** The pending entries that touch tithes or offerings, reversals included. */
const touches = (entries: readonly Entry[], funds: readonly Fund[]) =>
  entries.some((entry) => funds.some((fund) => fund.id === entry.fundId) && (entry.type === 'INCOME' || entry.reversedType === 'INCOME'));

export function home({ today, funds, entries, reconciliations }: HomeInput): Home {
  const open = reconciliations.find((reconciliation) => reconciliation.status === 'OPEN') ?? null;
  const closed = reconciliations
    .filter((reconciliation) => reconciliation.status === 'CLOSED')
    .sort((a, b) => (b.closedAt?.getTime() ?? 0) - (a.closedAt?.getTime() ?? 0));
  const lastClosed = closed[0] ?? null;

  const summary = fortnightSummary(funds, entries, lastClosed);
  const pending = pendingEntries(entries);
  const tithesFund = funds.find((fund) => fund.kind === 'TITHES');
  const offeringsFund = funds.find((fund) => fund.kind === 'OFFERINGS');
  const registered = touches(
    pending,
    [tithesFund, offeringsFund].filter((fund): fund is Fund => Boolean(fund)),
  );

  // A church that has not held a meeting yet: the opening balances are not one.
  const isNew = !closed.some((reconciliation) => !reconciliation.opening);
  // The open one, or the one `planOpen` would open today: the same rule, even when that fortnight is already closed.
  const fortnight = open?.fortnight ?? fortnightOf(today);

  return {
    nextMeeting: {
      fortnight: capitalized(fortnightName(fortnight)),
      skippedWarning: skippedFortnightWarning(skippedFortnights(reconciliations, open?.meetingDate ?? today)),
      pending: registered
        ? {
            tithes: summary.tithes,
            offerings: summary.offerings,
            total: summary.fortnight,
            count: countText(pendingIncomes(pending, tithesFund), pendingIncomes(pending, offeringsFund)),
          }
        : null,
      open: open && { id: open.id, label: `Conciliación en curso: ${reconciliationName(open)}` },
      nextStep: isNew && !open && !registered ? FIRST_STEP : null,
    },
  };
}
