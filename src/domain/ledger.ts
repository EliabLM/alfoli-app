/**
 * The ledger (Libro) of a church (spec #1, stories 22, 24, 25, 30, 32 and
 * 40). Pure: no database or framework. The treasury service loads the funds
 * and the entries of the church, asks these functions and saves the result.
 * Balances are always added up from the entries, never stored.
 */

import { cashAccount, type MoneyAccount } from "./accounts";
import type { CatalogItem } from "./catalog";
import type { Fund, Rejection } from "./funds";
import type { LineItemType } from "./line-items";
import type { Member } from "./members";
import { groupPesos, parsePesos, type Cents } from "./money";

/**
 * Income, expense and the two transfers (traslados). A transfer is one entry
 * that moves money inside the books: it never counts as income or expense.
 * A reversal (anulación) is the inverse of one of them (stories 37 and 38).
 * An opening balance (saldo inicial) is the money the book starts with (story
 * 19): it adds to its fund and account without being an income of any day.
 */
export type EntryType =
  | "INCOME"
  | "EXPENSE"
  | "FUND_TRANSFER"
  | "ACCOUNT_TRANSFER"
  | "OPENING_BALANCE"
  | "REVERSAL";

/** What can be reversed: anything but a reversal. */
export type ReversibleType = Exclude<EntryType, "REVERSAL">;

export type Entry = {
  id: string;
  type: EntryType;
  /** The date the treasurer notes (YYYY-MM-DD), not the day it was recorded: for the incomes of a meeting, its fortnight. */
  date: string;
  concept: string;
  /** Always positive: the type says which way it goes. */
  amount: Cents;
  /** The fund of the entry; for a fund transfer, the fund of origin. */
  fundId: string;
  /** The account where the money is; for a transfer between accounts, the account of origin. */
  accountId: string;
  /** Only a transfer between accounts has an account of destination. */
  toAccountId: string | null;
  /** Only a fund transfer has a fund of destination. */
  toFundId: string | null;
  /** The member who gave it: only a tithe has one. */
  memberId: string | null;
  /** A tithe whose giver is not identified: it carries no member (spec 113, stories 27 to 33). */
  anonymous?: boolean;
  /** Whether an income of the fund General is a tithe or an offering (issue 162); its reversal copies it. */
  incomeClass?: IncomeClass | null;
  /** Only an expense has a ministry (the one that spends). */
  ministryId: string | null;
  /** The optional line item (rubro) of an expense. */
  lineItemId: string | null;
  /** Payment to a person tied to the treasury: listed apart (story 27). */
  relatedParty: boolean;
  /** When it was recorded: orders the entries of one same date. */
  recordedAt: Date;
  /** The reconciliation that took it; empty while it is pending (story 36). */
  reconciliationId?: string | null;
  /** Set on each cash offering noted in a count (loose cash): the reconciliation it was counted in. */
  looseCashOfId?: string | null;
  /** Set on an income by transfer recorded in a count: the reconciliation it was recorded in. */
  countedTransferOfId?: string | null;
  /**
   * The three only on a reversal: the entry it reverses, the type of that one
   * (it says which way the money goes back) and why. The rest of the reversal
   * copies the original, so each entry adds up on its own.
   */
  reversesId?: string | null;
  reversedType?: ReversibleType | null;
  reversalReason?: string | null;
};

/** An entry of the book about to be saved, already in its account. */
export type PlannedEntry = Omit<Entry, "id" | "recordedAt">;

/** What the treasurer typed in the form. */
export type IncomeInput = {
  date: string;
  concept: string;
  amount: string;
  fundId: string;
  accountId: string;
  /** Empty or missing when nobody is identified. */
  memberId?: string;
  /** The «Anónimo» box: a tithe without a member. */
  anonymous?: boolean;
  /** Diezmo or Ofrenda, chosen where the fund is: only for the fund General. */
  incomeClass?: string;
};

/**
 * The rule of tithe and offering (spec #1, stories 23 and 24; spec 113,
 * stories 27 to 33; issue 162): tithes and offerings are incomes of the fund
 * General, and the class of the income tells them apart. A tithe carries the
 * member who gave it unless it is marked as anonymous; an offering carries
 * nobody, even if it came in an envelope. The fund General is told by its
 * kind, never by its name; the incomes of any other fund have no class.
 */
export type IncomeKind = "TITHE" | "OFFERING" | "OTHER";

/** The class of an income of the fund General (issue 162). */
export type IncomeClass = Exclude<IncomeKind, "OTHER">;

/** Whether an entry is a tithe, an offering or anything else, by its class; its reversal copies it. */
export function incomeKind(entry: Pick<Entry, "incomeClass">): IncomeKind {
  return entry.incomeClass ?? "OTHER";
}

/** The fund General of the church: where the tithes and the offerings go. */
export const generalFund = (funds: readonly Fund[]): Fund | undefined =>
  funds.find((fund) => fund.kind === "GENERAL");

export const isIncomeClass = (value: string): value is IncomeClass =>
  value === "TITHE" || value === "OFFERING";

/** A cash offering: an offering in the account Efectivo. */
export function isCashOffering(
  entry: Pick<Entry, "type" | "accountId" | "incomeClass">,
  accounts: readonly MoneyAccount[],
): boolean {
  return (
    entry.type === "INCOME" &&
    entry.accountId === cashAccount(accounts)?.id &&
    entry.incomeClass === "OFFERING"
  );
}

const DEFAULT_CONCEPT: Record<IncomeKind, string> = {
  TITHE: "Diezmo",
  OFFERING: "Ofrenda",
  OTHER: "",
};

export const ANONYMOUS_TITHE = "Diezmo anónimo";

/** The concept of a tithe, with or without the mark: the one the app wrote follows it; one typed by hand is kept. */
export function titheConcept(concept: string, anonymous: boolean): string {
  const written = concept.trim();
  if (
    written &&
    written !== DEFAULT_CONCEPT.TITHE &&
    written !== ANONYMOUS_TITHE
  )
    return concept;
  return anonymous ? ANONYMOUS_TITHE : DEFAULT_CONCEPT.TITHE;
}

/**
 * The concept after the treasurer picks Diezmo, Ofrenda or another fund in the
 * income form: an empty concept, or one the form wrote itself, becomes
 * «Diezmo» or «Ofrenda» (or empty again for another fund). One the treasurer
 * typed is kept.
 */
export function conceptForKind(
  concept: string,
  previous: IncomeKind | null,
  next: IncomeKind,
): string {
  const written = concept.trim();
  const auto = previous ? DEFAULT_CONCEPT[previous] : "";
  const wasAnonymous = written === ANONYMOUS_TITHE && previous === "TITHE";
  if (written && written !== auto && !wasAnonymous) return concept;
  return DEFAULT_CONCEPT[next];
}

/** What the treasurer typed in the expense form; `lineItemId` is empty when there is none. */
export type ExpenseInput = IncomeInput & {
  ministryId: string;
  lineItemId: string;
  relatedParty: boolean;
};

export const MAX_CONCEPT_LENGTH = 200;

export function isCalendarDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
  );
}

type Basics = Pick<PlannedEntry, "date" | "concept" | "amount">;

/** The rules every money movement shares: real date, concept and whole pesos. */
function checkBasics(
  input: Pick<IncomeInput, "date" | "concept" | "amount">,
  errors: string[],
  defaultConcept = "",
): Basics | null {
  const date = input.date.trim();
  if (!isCalendarDate(date)) errors.push("La fecha no es válida.");

  // The concept of a tithe or an offering is filled in when left empty.
  const concept = input.concept.trim().replace(/\s+/g, " ") || defaultConcept;
  if (!concept) errors.push("Falta el concepto.");
  else if (concept.length > MAX_CONCEPT_LENGTH) {
    errors.push(
      `El concepto debe tener como máximo ${MAX_CONCEPT_LENGTH} caracteres.`,
    );
  }

  const amount = parsePesos(input.amount);
  if (!amount.ok) errors.push(...amount.errors);

  return errors.length === 0 && amount.ok
    ? { date, concept, amount: amount.cents }
    : null;
}

/**
 * Only the fund General takes a new income, expense or transfer between
 * accounts (issue 173): a set-aside fund receives money only from the
 * distribution and gives it out with an outflow, in no account. `keep` is the
 * fund an entry being corrected already has: an old one of a set-aside fund.
 */
type GeneralOnly = { error: string; keep?: string };

export const INCOME_IN_GENERAL =
  "El ingreso va al fondo General: un fondo apartado solo recibe plata del reparto.";
export const EXPENSE_FROM_GENERAL =
  "El gasto sale del fondo General: lo que sale de un fondo apartado es una salida, en el libro del fondo.";
export const TRANSFER_IN_GENERAL =
  "El traslado entre cuentas es del fondo General: la plata de un fondo apartado no está en una cuenta.";

/** Whether a fund is out of what `rule` lets an entry use. */
const outsideGeneral = (
  fund: Fund | undefined,
  rule: GeneralOnly | undefined,
): boolean =>
  Boolean(rule && fund && fund.kind !== "GENERAL" && fund.id !== rule.keep);

/**
 * The fund must be one of the church of the user (one of another church is
 * not there) and active. `which` names it when a movement has two ('de origen').
 */
function checkFund(
  funds: readonly Fund[],
  id: string,
  errors: string[],
  which = "",
  rule?: GeneralOnly,
): Fund | null {
  const suffix = which ? ` ${which}` : "";
  const fund = funds.find((candidate) => candidate.id === id);
  if (!id) errors.push(`Elija el fondo${suffix}.`);
  else if (!fund) errors.push(`El fondo${suffix} no existe.`);
  else if (outsideGeneral(fund, rule)) errors.push(rule!.error);
  else if (!fund.active)
    errors.push(
      `El fondo «${fund.name}» está inactivo: actívelo o elija otro.`,
    );
  else return fund;
  return null;
}

const NO_ACCOUNT_ERROR = "Elija la cuenta.";

/**
 * The account must be one of the church of the user (one of another church is
 * not there) and active. `which` names it when a movement has two ('de origen').
 */
function checkAccount(
  accounts: readonly MoneyAccount[],
  id: string,
  errors: string[],
  which = "",
): MoneyAccount | null {
  const suffix = which ? ` ${which}` : "";
  const account = accounts.find((candidate) => candidate.id === id);
  if (!id) errors.push(`Elija la cuenta${suffix}.`);
  else if (!account) errors.push(`La cuenta${suffix} no existe.`);
  else if (!account.active)
    errors.push(
      `La cuenta «${account.name}» está desactivada: reactívela o elija otra.`,
    );
  else return account;
  return null;
}

/** Where the money of an entry is: its account, with no destination. */
const inAccount = (account: MoneyAccount) => ({
  accountId: account.id,
  toAccountId: null,
});

/** What an income or an expense is checked against: the catalogs of the church of the user. */
export type EntryCatalogs = {
  funds: readonly Fund[];
  accounts: readonly MoneyAccount[];
};

type Checked = {
  errors: string[];
  common: Pick<
    PlannedEntry,
    "date" | "concept" | "amount" | "fundId" | "accountId" | "toAccountId"
  > | null;
};

/**
 * The rules of an income or an expense: the shared ones, an active fund and an
 * active account. `defaultConcept` fills an empty concept (that of a tithe or an offering).
 */
function checkMovement(
  catalogs: EntryCatalogs,
  input: IncomeInput,
  rule: GeneralOnly,
  defaultConcept = "",
): Checked {
  const errors: string[] = [];
  const basics = checkBasics(input, errors, defaultConcept);
  const fund = checkFund(catalogs.funds, input.fundId, errors, "", rule);
  const account = checkAccount(catalogs.accounts, input.accountId, errors);

  if (errors.length > 0 || !basics || !fund || !account)
    return { errors, common: null };
  return {
    errors,
    common: { ...basics, fundId: fund.id, ...inAccount(account) },
  };
}

const NO_GIVER_ERROR = "Elija el miembro o marque Anónimo.";

const NO_CLASS_ERROR = "Elija Diezmo u Ofrenda.";

/**
 * Checks an income before it is saved; every problem is reported at once. It
 * goes to the fund General; `keepFundId` is the fund of an old income being corrected.
 */
export function planIncome(
  catalogs: EntryCatalogs & { members?: readonly Member[] },
  input: IncomeInput,
  keepFundId?: string,
): { ok: true; entry: PlannedEntry } | Rejection {
  const { funds, members = [] } = catalogs;
  const anonymous = input.anonymous === true;
  const typed = input.incomeClass?.trim() ?? "";
  const incomeClass = isIncomeClass(typed) ? typed : null;
  const kind = incomeKind({ incomeClass });
  const concept =
    kind === "TITHE" ? titheConcept(input.concept, anonymous) : input.concept;
  const rule = { error: INCOME_IN_GENERAL, keep: keepFundId };
  const { errors, common } = checkMovement(
    catalogs,
    { ...input, concept },
    rule,
    DEFAULT_CONCEPT[kind],
  );

  // Only the income carries a class and a member; an expense of the fund General asks for neither.
  const fund = funds.find((candidate) => candidate.id === input.fundId);
  const memberId = input.memberId?.trim() || null;
  if (fund?.active && !outsideGeneral(fund, rule)) {
    if (fund.kind === "GENERAL" ? !incomeClass : typed) {
      errors.push(
        fund.kind === "GENERAL"
          ? NO_CLASS_ERROR
          : "El diezmo y la ofrenda van al fondo General.",
      );
    } else if (anonymous && kind !== "TITHE") {
      errors.push("Solo un diezmo puede ser anónimo.");
    } else if (kind === "TITHE") {
      if (anonymous) {
        if (memberId) errors.push("Un diezmo anónimo no lleva miembro.");
      } else if (!memberId) {
        errors.push(NO_GIVER_ERROR);
      } else {
        // The members come from the church of the user too.
        const member = members.find((candidate) => candidate.id === memberId);
        if (!member) errors.push("El miembro no existe.");
        else if (!member.active)
          errors.push(
            `El miembro «${member.name}» está inactivo: actívelo o elija otro.`,
          );
      }
    } else if (memberId) {
      errors.push(
        kind === "OFFERING"
          ? "La ofrenda no se identifica con un miembro: déjela sin miembro."
          : "Solo el diezmo lleva miembro.",
      );
    }
  }

  if (errors.length > 0 || !common) return { ok: false, errors };
  return {
    ok: true,
    entry: {
      type: "INCOME",
      ...common,
      incomeClass,
      toFundId: null,
      memberId,
      ...(anonymous && { anonymous }),
      ministryId: null,
      lineItemId: null,
      relatedParty: false,
    },
  };
}

/** Error for a catalog choice, or null if it can be used (an empty `id` is the caller's business). */
function catalogError(
  noun: "ministerio" | "rubro",
  items: readonly CatalogItem[],
  id: string,
): string | null {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) return `El ${noun} no existe.`;
  return item.active
    ? null
    : `El ${noun} «${item.name}» está inactivo: actívelo o elija otro.`;
}

/** A line item as an expense looks at it: only one of payment is taken. */
type ExpenseLineItem = CatalogItem & { type?: LineItemType };

/**
 * Checks an expense before it is saved: an income's rules plus the ministry and
 * the optional line item. It leaves the fund General; `keepFundId` is the fund
 * of an old expense being corrected.
 */
export function planExpense(
  catalogs: EntryCatalogs & {
    ministries: readonly CatalogItem[];
    lineItems: readonly ExpenseLineItem[];
  },
  input: ExpenseInput,
  keepFundId?: string,
): { ok: true; entry: PlannedEntry } | Rejection {
  const { errors, common } = checkMovement(catalogs, input, {
    error: EXPENSE_FROM_GENERAL,
    keep: keepFundId,
  });

  if (!input.ministryId) errors.push("Elija el ministerio.");
  else {
    const error = catalogError(
      "ministerio",
      catalogs.ministries,
      input.ministryId,
    );
    if (error) errors.push(error);
  }
  if (input.lineItemId) {
    const error = catalogError("rubro", catalogs.lineItems, input.lineItemId);
    const chosen = catalogs.lineItems.find(
      (candidate) => candidate.id === input.lineItemId,
    );
    if (error) errors.push(error);
    else if (chosen?.type === "TRANSFER") {
      errors.push(
        `El rubro «${chosen.name}» traslada a un fondo: en un gasto elija un rubro de pago.`,
      );
    }
  }

  if (errors.length > 0 || !common) return { ok: false, errors };
  return {
    ok: true,
    entry: {
      type: "EXPENSE",
      ...common,
      toFundId: null,
      memberId: null,
      ministryId: input.ministryId,
      lineItemId: input.lineItemId || null,
      relatedParty: input.relatedParty,
    },
  };
}

/** What the treasurer typed to move money from one fund to another, in the account where it sits. */
export type FundTransferInput = {
  date: string;
  concept: string;
  amount: string;
  fromFundId: string;
  toFundId: string;
  accountId: string;
};

/** What the treasurer typed to move money from one account to another, inside one fund. */
export type AccountTransferInput = {
  date: string;
  concept: string;
  amount: string;
  fundId: string;
  fromAccountId: string;
  toAccountId: string;
};

/**
 * Checks a transfer between funds (story 28): one entry with the fund of
 * origin and the fund of destination. The account is where the money sits, so
 * the accounts' balances do not change. A fund left below zero is no reason to refuse it.
 */
export function planFundTransfer(
  catalogs: EntryCatalogs,
  input: FundTransferInput,
): { ok: true; entry: PlannedEntry } | Rejection {
  const errors: string[] = [];
  const basics = checkBasics(input, errors);
  const from = checkFund(catalogs.funds, input.fromFundId, errors, "de origen");
  const to = checkFund(catalogs.funds, input.toFundId, errors, "de destino");
  if (input.fromFundId && input.fromFundId === input.toFundId) {
    errors.push("El fondo de origen y el de destino deben ser distintos.");
  }
  const account = checkAccount(catalogs.accounts, input.accountId, errors);

  if (errors.length > 0 || !basics || !from || !to || !account)
    return { ok: false, errors };
  return {
    ok: true,
    entry: {
      type: "FUND_TRANSFER",
      ...basics,
      fundId: from.id,
      toFundId: to.id,
      ...inAccount(account),
      memberId: null,
      ministryId: null,
      lineItemId: null,
      relatedParty: false,
    },
  };
}

/** The concept of a transfer between accounts left without one. */
export const ACCOUNT_TRANSFER_CONCEPT = "Traslado entre cuentas";

/**
 * Checks a transfer between accounts (story 29; spec 155, stories 16 and 17):
 * one entry with the account of origin and the account of destination, two
 * different active accounts, without changing the fund nor the total.
 */
export function planAccountTransfer(
  catalogs: EntryCatalogs,
  input: AccountTransferInput,
): { ok: true; entry: PlannedEntry } | Rejection {
  const errors: string[] = [];
  const basics = checkBasics(input, errors, ACCOUNT_TRANSFER_CONCEPT);
  const fund = checkFund(catalogs.funds, input.fundId, errors, "", {
    error: TRANSFER_IN_GENERAL,
  });
  const from = checkAccount(
    catalogs.accounts,
    input.fromAccountId,
    errors,
    "de origen",
  );
  const to = checkAccount(
    catalogs.accounts,
    input.toAccountId,
    errors,
    "de destino",
  );
  if (from && to && from.id === to.id)
    errors.push("La cuenta de origen y la de destino deben ser distintas.");

  if (errors.length > 0 || !basics || !fund || !from || !to)
    return { ok: false, errors };
  return {
    ok: true,
    entry: {
      type: "ACCOUNT_TRANSFER",
      ...basics,
      fundId: fund.id,
      toFundId: null,
      accountId: from.id,
      toAccountId: to.id,
      memberId: null,
      ministryId: null,
      lineItemId: null,
      relatedParty: false,
    },
  };
}

/** The form values of a saved entry, so the edit form starts with what is in the book. */
export function entryInput(entry: Entry): ExpenseInput {
  return {
    date: entry.date,
    concept: entry.concept,
    amount: groupPesos((entry.amount / 100n).toString()),
    fundId: entry.fundId,
    accountId: entry.accountId,
    memberId: entry.memberId ?? "",
    ...(entry.anonymous && { anonymous: true }),
    incomeClass: entry.incomeClass ?? "",
    ministryId: entry.ministryId ?? "",
    lineItemId: entry.lineItemId ?? "",
    relatedParty: entry.relatedParty,
  };
}

/**
 * Checks the edit of a pending entry (spec #1, story 35). The type does not
 * change: an income stays an income, and both follow the rules of a new one.
 * A transfer is not edited here: it is deleted and recorded again.
 * A reconciled entry is not edited at all, only reversed (ADR 0002).
 */
export function planEdit(
  catalogs: EntryCatalogs & {
    members: readonly Member[];
    ministries: readonly CatalogItem[];
    lineItems: readonly ExpenseLineItem[];
  },
  entry: Entry,
  input: ExpenseInput,
): { ok: true; entry: PlannedEntry } | Rejection {
  const reconciled = reconciledRejection(entry);
  if (reconciled) return reconciled;
  if (entry.type === "REVERSAL")
    return {
      ok: false,
      errors: [
        "Una anulación no se edita: si hay un error, bórrela y anule de nuevo.",
      ],
    };
  if (entry.type === "OPENING_BALANCE") {
    return {
      ok: false,
      errors: [
        "Un saldo inicial no se edita aquí: corríjalo en la conciliación.",
      ],
    };
  }
  // What the entry already points to stays valid even if it was deactivated since: only a new choice must be active.
  const keep = <T extends { id: string; active: boolean }>(
    items: readonly T[],
    id: string | null,
  ): T[] =>
    items.map((item) =>
      item.id === id && id !== null ? { ...item, active: true } : item,
    );
  const current = {
    funds: keep(catalogs.funds, entry.fundId),
    accounts: keep(catalogs.accounts, entry.accountId),
    members: keep(catalogs.members, entry.memberId),
    ministries: keep(catalogs.ministries, entry.ministryId),
    lineItems: keep(catalogs.lineItems, entry.lineItemId),
  };
  // An old entry of a set-aside fund can stay in it, or move to the fund General (issue 173).
  if (entry.type === "INCOME") return planIncome(current, input, entry.fundId);
  if (entry.type === "EXPENSE")
    return planExpense(current, input, entry.fundId);
  return {
    ok: false,
    errors: ["Un traslado no se edita: bórrelo y regístrelo de nuevo."],
  };
}

/** A reconciled entry is never changed: it is only reversed (story 36). */
function reconciledRejection(entry: Entry): Rejection | null {
  return entry.reconciliationId
    ? {
        ok: false,
        errors: [
          "El movimiento ya está conciliado: no se edita ni se borra, solo se anula.",
        ],
      }
    : null;
}

/** Checks the deletion of an entry: only a pending one is deleted (story 35). */
export function planDelete(entry: Entry): { ok: true } | Rejection {
  return reconciledRejection(entry) ?? { ok: true };
}

export const MAX_REASON_LENGTH = 500;

const REVERSAL_PREFIX = "Anulación: ";

/** The concept of the entry a reversal undoes: its own without what says it is a reversal. */
export function reversedConcept(concept: string): string {
  return concept.startsWith(REVERSAL_PREFIX)
    ? concept.slice(REVERSAL_PREFIX.length)
    : concept;
}

/** How a reversal names the entry it undoes: the one of a tithe also says who gave it, or «Anónimo». */
export function reversedTitle({
  concept,
  memberName,
  anonymous,
}: Pick<LedgerRow, "concept" | "memberName" | "anonymous">): string {
  const original = reversedConcept(concept);
  if (memberName) return `${original} · ${memberName}`;
  // «Diezmo anónimo · Anónimo» would say it twice.
  return anonymous ? `${titheConcept(original, false)} · Anónimo` : original;
}

/**
 * The inverse movement of a reconciled one (stories 37 and 38): the same money
 * going back, pointing to the original, with the reason. It is born pending
 * and the next reconciliation takes it; the original is not touched. No fund
 * or member has to be active: this undoes what is already in the book.
 */
export function planReversal(
  entries: readonly Entry[],
  original: Entry,
  input: { reason: string; date: string },
): { ok: true; entry: PlannedEntry } | Rejection {
  const reject = (error: string): Rejection => ({ ok: false, errors: [error] });
  if (original.type === "REVERSAL")
    return reject(
      "Una anulación no se anula: registre de nuevo el movimiento.",
    );
  if (!original.reconciliationId)
    return reject(
      "El movimiento está pendiente: no se anula, se edita o se borra.",
    );
  if (entries.some((entry) => entry.reversesId === original.id))
    return reject("El movimiento ya está anulado.");
  const reason = input.reason.trim().replace(/\s+/g, " ");
  if (!reason) return reject("Escriba el motivo de la anulación.");
  if (reason.length > MAX_REASON_LENGTH)
    return reject(
      `El motivo debe tener como máximo ${MAX_REASON_LENGTH} caracteres.`,
    );

  const {
    fundId,
    accountId,
    toAccountId,
    toFundId,
    memberId,
    ministryId,
    lineItemId,
    relatedParty,
    amount,
    incomeClass,
  } = original;
  return {
    ok: true,
    entry: {
      type: "REVERSAL",
      date: input.date,
      concept: `${REVERSAL_PREFIX}${original.concept}`.slice(
        0,
        MAX_CONCEPT_LENGTH,
      ),
      amount,
      fundId,
      accountId,
      toAccountId,
      toFundId,
      memberId,
      ...(original.anonymous && { anonymous: true }),
      ...(incomeClass && { incomeClass }),
      ministryId,
      lineItemId,
      relatedParty,
      reversesId: original.id,
      reversedType: original.type,
      reversalReason: reason,
    },
  };
}

/** How the book and the minutes call a row: the concept, with who gave a tithe or that nobody is identified. */
export function entryTitle({
  concept,
  memberName,
  anonymous,
}: Pick<LedgerRow, "concept" | "memberName" | "anonymous">): string {
  if (memberName) return `${concept} · ${memberName}`;
  return anonymous && !concept.includes(ANONYMOUS_TITHE)
    ? `${concept} · ${ANONYMOUS_TITHE}`
    : concept;
}

/** One line of the ledger, as the paper book: Fecha | Concepto | Ingreso | Gasto | Saldo. */
export type LedgerRow = {
  id: string;
  type: EntryType;
  date: string;
  concept: string;
  /** The ids are what the filters of the book compare; the names, what it shows. */
  fundId: string;
  fundName: string;
  /** Tithe or offering, in the fund General (issue 162); missing for the rest. */
  incomeClass?: IncomeClass | null;
  /** The fund of destination of a fund transfer; null for the rest. */
  toFundId: string | null;
  accountId: string;
  accountName: string;
  ministryId: string | null;
  ministryName: string | null;
  lineItemId: string | null;
  lineItemName: string | null;
  relatedParty: boolean;
  /** What the entry moves, always positive: the only figure of a transfer, which is neither income nor expense. */
  amount: Cents;
  /** Where a transfer sends the money (the row's fund and account are its origin); null for the rest. */
  transfer: {
    toFundName: string | null;
    toAccountId: string | null;
    toAccountName: string | null;
  } | null;
  /** A transfer or an opening balance is neither income nor expense. The reversal of an income is money going out, and the other way round. */
  income: Cents | null;
  expense: Cents | null;
  /** What the row adds to the whole book, with its sign: zero for a transfer. */
  net: Cents;
  /** The member of a tithe. The name is read from the catalog, so it is never copied into the entry. */
  memberId: string | null;
  memberName: string | null;
  /** A tithe whose giver is not identified, or the reversal of one. */
  anonymous: boolean;
  /** The balance of the whole book after this line. */
  balance: Cents;
  /** Taken by a closed reconciliation: it is not edited or deleted any more. */
  reconciled: boolean;
  /** Set on a reversal: why it was made. */
  reversal: { reason: string } | null;
  /** A reversal points to this one. It stays in the book. */
  reversed: boolean;
  /** Reconciled, not a reversal and not reversed yet. */
  reversible: boolean;
};

export type Ledger = {
  rows: LedgerRow[];
  /** Active accounts, and deactivated ones that still hold money, in the order of the catalog. */
  byAccount: {
    accountId: string;
    name: string;
    active: boolean;
    balance: Cents;
  }[];
  total: Cents;
  /** The payments to related parties, listed apart (story 27), with what they add up to. */
  relatedParty: { rows: LedgerRow[]; total: Cents };
};

/** A change in the balance of one fund and one account. */
type Effect = { fundId: string; accountId: string; amount: Cents };

/** The type that says which way the money of an entry goes, and its sign: a reversal is its original backwards. */
function direction(entry: Pick<Entry, "type" | "reversedType" | "amount">): {
  type: ReversibleType;
  amount: Cents;
} {
  if (entry.type !== "REVERSAL")
    return { type: entry.type, amount: entry.amount };
  // The database keeps every reversal with its original, so the type is there.
  return { type: entry.reversedType!, amount: -entry.amount };
}

/** What an entry adds to the funds and the accounts; a transfer takes from one place and gives to another. */
function effects(entry: Entry): Effect[] {
  const { fundId, accountId } = entry;
  const { type, amount } = direction(entry);
  switch (type) {
    case "INCOME":
    case "OPENING_BALANCE":
      return [{ fundId, accountId, amount }];
    case "EXPENSE":
      return [{ fundId, accountId, amount: -amount }];
    case "FUND_TRANSFER":
      return [
        { fundId, accountId, amount: -amount },
        { fundId: entry.toFundId ?? fundId, accountId, amount },
      ];
    case "ACCOUNT_TRANSFER":
      return [
        { fundId, accountId, amount: -amount },
        { fundId, accountId: entry.toAccountId ?? accountId, amount },
      ];
  }
}

/** The balance of every fund that has entries, added up from them. */
export function fundBalances(entries: readonly Entry[]): Map<string, Cents> {
  const balances = new Map<string, Cents>();
  for (const entry of entries) {
    for (const effect of effects(entry)) {
      balances.set(
        effect.fundId,
        (balances.get(effect.fundId) ?? 0n) + effect.amount,
      );
    }
  }
  return balances;
}

/**
 * What the book says there is in each account that has entries, added up from
 * them: of every fund, or of `fundId` only. The money of the set-aside funds is
 * kept apart, so what each account holds is that of the fund General (issue 173).
 */
export function accountBalances(
  entries: readonly Entry[],
  fundId?: string,
): Map<string, Cents> {
  const balances = new Map<string, Cents>();
  for (const entry of entries) {
    for (const effect of effects(entry)) {
      if (fundId && effect.fundId !== fundId) continue;
      balances.set(
        effect.accountId,
        (balances.get(effect.accountId) ?? 0n) + effect.amount,
      );
    }
  }
  return balances;
}

/** What an entry adds to the whole book: nothing for a transfer. */
export function bookAmount(
  entry: Pick<Entry, "type" | "reversedType" | "amount">,
): Cents {
  const { type, amount } = direction(entry);
  switch (type) {
    case "INCOME":
    case "OPENING_BALANCE":
      return amount;
    case "EXPENSE":
      return -amount;
    default:
      return 0n;
  }
}

function byRealDate(a: Entry, b: Entry): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const recorded = a.recordedAt.getTime() - b.recordedAt.getTime();
  if (recorded !== 0) return recorded;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * The ledger with its balances, added up from the entries: the whole book, or
 * the book of one fund. The Libro is the book of the fund General (issue 173):
 * its rows are what moves that fund, and the transfer of the distribution to a
 * set-aside fund is money that leaves it. The old entries of a set-aside fund
 * are in the book of their fund.
 */
export function ledger(
  funds: readonly Fund[],
  entries: readonly Entry[],
  names: {
    ministries?: readonly CatalogItem[];
    lineItems?: readonly CatalogItem[];
    members?: readonly Member[];
    accounts?: readonly MoneyAccount[];
    /** The book of this fund only (issue 173): the Libro is the book of the fund General. */
    fundId?: string;
  } = {},
): Ledger {
  const { fundId: only } = names;
  // What an entry adds to the book: to the whole of it, or to the one fund.
  const net = (entry: Entry): Cents =>
    only
      ? effects(entry).reduce(
          (sum, effect) => (effect.fundId === only ? sum + effect.amount : sum),
          0n,
        )
      : bookAmount(entry);
  const moves = (entry: Entry) =>
    !only || effects(entry).some((effect) => effect.fundId === only);
  const accountBalance = accountBalances(entries, only);
  const accounts = names.accounts ?? [];
  const fundName = new Map(funds.map((fund) => [fund.id, fund.name]));
  const accountName = new Map(
    accounts.map((account) => [account.id, account.name]),
  );
  const ministryName = new Map(
    (names.ministries ?? []).map((item) => [item.id, item.name]),
  );
  const lineItemName = new Map(
    (names.lineItems ?? []).map((item) => [item.id, item.name]),
  );
  const memberName = new Map(
    (names.members ?? []).map((member) => [member.id, member.name]),
  );

  const reversed = new Set(
    entries.map((entry) => entry.reversesId).filter(Boolean),
  );

  let total = 0n;
  const rows = entries
    .filter(moves)
    .sort(byRealDate)
    .map((entry): LedgerRow => {
      const amount = net(entry);
      total += amount;
      const { type } = direction(entry);
      const isTransfer =
        type === "FUND_TRANSFER" || type === "ACCOUNT_TRANSFER";
      const isReversal = entry.type === "REVERSAL";
      // A reversed transfer goes back: its row reads from the destination to the origin.
      const back = isReversal && isTransfer;
      const fundId = (back && entry.toFundId) || entry.fundId;
      const toFundId = back && entry.toFundId ? entry.fundId : entry.toFundId;
      const accountId = (back && entry.toAccountId) || entry.accountId;
      const toAccountId =
        back && entry.toAccountId ? entry.accountId : entry.toAccountId;
      const reconciled = Boolean(entry.reconciliationId);
      return {
        id: entry.id,
        type: entry.type,
        amount: entry.amount,
        date: entry.date,
        concept: entry.concept,
        fundId,
        fundName: fundName.get(fundId) ?? "",
        // Only where there is one: the other rows stay as they were.
        ...(entry.incomeClass && { incomeClass: entry.incomeClass }),
        toFundId,
        accountId,
        accountName: accountName.get(accountId) ?? "",
        ministryId: entry.ministryId,
        ministryName:
          (entry.ministryId && ministryName.get(entry.ministryId)) || null,
        lineItemId: entry.lineItemId,
        lineItemName:
          (entry.lineItemId && lineItemName.get(entry.lineItemId)) || null,
        relatedParty: entry.relatedParty,
        transfer: isTransfer
          ? {
              toFundName: (toFundId && fundName.get(toFundId)) || null,
              toAccountId,
              toAccountName:
                (toAccountId && accountName.get(toAccountId)) || null,
            }
          : null,
        income: amount > 0n && type !== "OPENING_BALANCE" ? amount : null,
        expense: amount < 0n && type !== "OPENING_BALANCE" ? -amount : null,
        net: amount,
        memberId: entry.memberId,
        memberName: (entry.memberId && memberName.get(entry.memberId)) || null,
        anonymous: entry.anonymous === true,
        balance: total,
        reconciled,
        reversal: isReversal ? { reason: entry.reversalReason ?? "" } : null,
        reversed: reversed.has(entry.id),
        reversible: reconciled && !isReversal && !reversed.has(entry.id),
      };
    });

  const relatedRows = rows.filter((row) => row.relatedParty);

  return {
    rows,
    byAccount: [
      ...accounts.filter((account) => account.active),
      ...accounts.filter((account) => !account.active),
    ]
      .filter(
        (account) =>
          account.active || (accountBalance.get(account.id) ?? 0n) !== 0n,
      )
      .map((account) => ({
        accountId: account.id,
        name: account.name,
        active: account.active,
        balance: accountBalance.get(account.id) ?? 0n,
      })),
    total,
    relatedParty: {
      rows: relatedRows,
      total: relatedRows.reduce((sum, row) => sum - row.net, 0n),
    },
  };
}

/** A field of the income or expense form that can be marked in red. */
export type FormField =
  "amount" | "fund" | "member" | "ministry" | "account" | "concept";

/**
 * What the income or expense form marks in red when the treasurer taps Save,
 * before going to the server, with the words of the Design. The service checks
 * everything again; this only spares a round trip for what is plainly missing.
 */
export function formProblems(
  type: "INCOME" | "EXPENSE",
  input: ExpenseInput,
  funds: readonly Fund[],
): Partial<Record<FormField, string>> {
  const problems: Partial<Record<FormField, string>> = {};
  const amount = parsePesos(input.amount);
  if (!amount.ok) {
    const [error] = amount.errors;
    problems.amount = error.startsWith("El monto no puede pasar")
      ? error
      : "Escriba un monto mayor que cero.";
  }

  const fund = funds.find((candidate) => candidate.id === input.fundId);
  const incomeClass =
    type === "INCOME" && input.incomeClass && isIncomeClass(input.incomeClass)
      ? input.incomeClass
      : null;
  // The fund General takes an income only as Diezmo or Ofrenda, which the form offers where the fund is chosen.
  if (!fund || (type === "INCOME" && fund.kind === "GENERAL" && !incomeClass))
    problems.fund = "Elija el fondo.";
  const kind = incomeKind({ incomeClass });
  if (kind === "TITHE" && !input.anonymous && !input.memberId?.trim())
    problems.member = NO_GIVER_ERROR;
  if (type === "EXPENSE" && !input.ministryId)
    problems.ministry = "Elija el ministerio que gasta.";
  if (!input.accountId) problems.account = NO_ACCOUNT_ERROR;
  if (!input.concept.trim() && kind === "OTHER")
    problems.concept = "Escriba el concepto.";
  return problems;
}

/** One day of the ledger, as the phone shows it. */
export type LedgerDay = { date: string; rows: LedgerRow[] };

/**
 * The ledger the most recent first (ALF-29): by real date, the last day on
 * top and, within a day, the last recorded first. Each row keeps its running
 * balance, which is added up in date order.
 */
export function ledgerByDay(rows: readonly LedgerRow[]): LedgerDay[] {
  const days: LedgerDay[] = [];
  for (const row of [...rows].reverse()) {
    const last = days.at(-1);
    if (last && last.date === row.date) last.rows.push(row);
    else days.push({ date: row.date, rows: [row] });
  }
  return days;
}
