/**
 * The home page (Inicio) of a church (spec 181): what is next and how the
 * church stands. Pure: no database or framework. It reuses the summary of the
 * fortnight and the rules of the reconciliation; it adds up nothing of its own.
 */

import type { Fund } from './funds';
import type { Entry } from './ledger';
import type { Cents } from './money';
import type { Reconciliation } from './reconciliation';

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

export function home(_input: HomeInput): Home {
  throw new Error('Not implemented');
}
