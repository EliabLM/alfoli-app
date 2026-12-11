/**
 * The distribution (Reparto) of a reconciliation (spec 156, issue 164): what
 * the meeting decides to do with the money of the fund General. Each line is a
 * line item (a payment or a transfer to a fund) with its concept and its parts,
 * each one an account and an amount; a line can be divided between accounts
 * (issue 166). Pure: no database or framework.
 */

import { cashAccount, type MoneyAccount } from './accounts';
import type { CatalogItem } from './catalog';
import type { Fund, Rejection } from './funds';
import { accountBalances, generalFund, MAX_CONCEPT_LENGTH, type Entry, type PlannedEntry } from './ledger';
import { byCatalogOrder, type LineItem } from './line-items';
import { decimalFromCents, formatPesos, parsePesos, type Cents } from './money';
import { beforeDistribution, openRejection, type Reconciliation } from './reconciliation';

/** Where the money of a line goes out from, and how much. */
export type DistributionPart = { accountId: string; amount: Cents };

export type DistributionLine = {
  id: string;
  lineItemId: string;
  /** The name of the person, or what it is for; the line of the tithe of tithes has none. */
  concept: string;
  /** Only a payment has one: the ministry that spends. */
  ministryId: string | null;
  /** One, or one per account when the line is divided between several (issue 166). */
  parts: DistributionPart[];
};

/** What the fund General holds in one account, the money the meeting distributes. */
export type AvailableMoney = {
  accountId: string;
  name: string;
  available: Cents;
};

export type AccountLeft = AvailableMoney & { distributed: Cents; left: Cents };

/** An account the lines take more from than it holds: a warning, which never blocks. */
export type Overdraft = { accountId: string; missing: Cents; message: string };

export type DistributionSheet = {
  accounts: AccountLeft[];
  overdrafts: Overdraft[];
  available: Cents;
  distributed: Cents;
  left: Cents;
};

/** The catalogs of the church a line points to. */
export type DistributionCatalogs = {
  lineItems: readonly LineItem[];
  accounts: readonly MoneyAccount[];
  ministries: readonly CatalogItem[];
};

/** What the screen sends: the amounts as the treasurer typed them. */
export type DistributionLineInput = {
  id: string;
  lineItemId: string;
  concept: string;
  ministryId: string | null;
  parts: { accountId: string; amount: string }[];
};

export type DistributionPlan =
  | {
      ok: true;
      /** All the lines, in their order. */
      lines: DistributionLine[];
      added: DistributionLine[];
      changed: { before: DistributionLine; after: DistributionLine }[];
      removed: DistributionLine[];
    }
  | Rejection;

export const MAX_DISTRIBUTION_LINES = 100;

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

export const LINE_ELSEWHERE = 'Una línea del reparto es de otra conciliación: recargue la página y vuelva a intentarlo.';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether an id can be one of a line: the screen makes them as UUIDs. */
export const isLineId = (id: string) => UUID.test(id);

/**
 * The money of the fund General in each account (story 11): every active
 * account, and a deactivated one while the fund holds money in it. Every entry
 * counts, the pending ones too, so the loose expenses recorded before the
 * meeting are already taken off. It is the money before the distribution of
 * this meeting, the same book the real money is compared with (issue 173).
 * A deactivated account also stays while a line of `lines` has a part in it,
 * so what is left by account adds up to what is left in all.
 * The set-aside funds keep their money apart.
 */
export function availableMoney(
  funds: readonly Fund[],
  entries: readonly Entry[],
  accounts: readonly MoneyAccount[],
  lines: readonly Pick<DistributionLine, 'parts'>[] = [],
): AvailableMoney[] {
  const general = generalFund(funds);
  const balances = general ? accountBalances(beforeDistribution(entries, null), general.id) : new Map<string, Cents>();
  const used = new Set(lines.flatMap((line) => line.parts.map((part) => part.accountId)));
  return accounts
    .filter((account) => account.active || balances.get(account.id) || used.has(account.id))
    .map((account) => ({
      accountId: account.id,
      name: account.name,
      available: balances.get(account.id) ?? 0n,
    }));
}

/** The money of the fund General in each account before the distribution of a closed reconciliation, for its minutes (issue 165). */
export function availableAtClosing(
  funds: readonly Fund[],
  atClosing: readonly Entry[],
  reconciliationId: string,
  accounts: readonly MoneyAccount[],
): AvailableMoney[] {
  const general = generalFund(funds);
  const balances = general ? accountBalances(beforeDistribution(atClosing, reconciliationId), general.id) : new Map<string, Cents>();
  return accounts.map((account) => ({ accountId: account.id, name: account.name, available: balances.get(account.id) ?? 0n }));
}

/** An amount being typed, for the figures that follow it live: nothing, or what is not whole pesos, is zero. */
export function partAmount(typed: string): Cents {
  const amount = parsePesos(typed, { allowZero: true });
  return amount.ok ? amount.cents : 0n;
}

const lineTotal = (line: Pick<DistributionLine, 'parts'>) => line.parts.reduce((total, part) => total + part.amount, 0n);

/**
 * The warning of each account the lines overdraw (story 24), with the words of
 * the Design. An account the book already has below zero says nothing while no
 * line takes from it.
 */
function overdraftsOf(accounts: readonly AccountLeft[]): Overdraft[] {
  return accounts
    .filter((account) => account.distributed > 0n && account.left < 0n)
    .map(({ accountId, name, left }) => ({
      accountId,
      missing: -left,
      message: `Faltan ${formatPesos(-left)} en ${name}. Cambie la cuenta de alguna línea o baje un monto.`,
    }));
}

/**
 * What is distributed and what is left, in all and by account (stories 12 and
 * 23). Left can go below zero: an overdrawn account warns and never blocks.
 */
export function distributionSheet(
  available: readonly AvailableMoney[],
  lines: readonly Pick<DistributionLine, 'parts'>[],
): DistributionSheet {
  const used = new Map<string, Cents>();
  for (const part of lines.flatMap((line) => line.parts)) used.set(part.accountId, (used.get(part.accountId) ?? 0n) + part.amount);
  const rows = available.map((money) => {
    const distributed = used.get(money.accountId) ?? 0n;
    return { ...money, distributed, left: money.available - distributed };
  });
  const total = rows.reduce((sum, row) => sum + row.available, 0n);
  const distributed = lines.reduce((sum, line) => sum + lineTotal(line), 0n);
  return {
    accounts: rows,
    overdrafts: overdraftsOf(rows),
    available: total,
    distributed,
    left: total - distributed,
  };
}

/** The account of the part that Dividir adds to a line: the first active one it does not use yet, if there is one. */
export function accountToSplit(parts: readonly Pick<DistributionPart, 'accountId'>[], accounts: readonly MoneyAccount[]): MoneyAccount | undefined {
  return accounts.find((account) => account.active && !parts.some((part) => part.accountId === account.id));
}

/** The parts of a line, each in an active account: one deactivated since goes to Efectivo, added to what is there. */
function partsInActiveAccounts(parts: readonly DistributionPart[], accounts: readonly MoneyAccount[]): DistributionPart[] {
  const cash = cashAccount(accounts);
  const merged: DistributionPart[] = [];
  for (const part of parts) {
    const active = accounts.some((account) => account.id === part.accountId && account.active);
    const accountId = active || !cash ? part.accountId : cash.id;
    const same = merged.find((other) => other.accountId === accountId);
    if (same) same.amount += part.amount;
    else merged.push({ accountId, amount: part.amount });
  }
  return merged;
}

/**
 * The distribution a reconciliation starts with (stories 13 and 14): the lines
 * of the last closed one, with their concepts, amounts, accounts and
 * ministries; with none, every active line item in zero, in Efectivo, in the
 * order of the catalog. The lines of Otros gastos are for that fortnight only
 * and never pass on (grill of 9-dec), nor those of a line item deactivated
 * since. The first line is always the tithe of tithes with the proposal of
 * this meeting (issue 167): from the last one it only keeps the account.
 * `newId` gives each line its id.
 */
export function distributionTemplate(
  previous: readonly DistributionLine[] | null,
  catalogs: DistributionCatalogs,
  newId: () => string,
  /** The 10 % of the tithes of the meeting, truncated to thousands. */
  titheProposal: Cents,
): DistributionLine[] {
  const { lineItems, accounts, ministries } = catalogs;
  const cash = cashAccount(accounts);
  const tithe = lineItems.find((item) => item.kind === 'TITHE_OF_TITHES' && item.active);
  const passes = (item: LineItem | undefined): item is LineItem =>
    Boolean(item?.active && item.kind !== 'OTHER_EXPENSES' && item.kind !== 'TITHE_OF_TITHES');

  const titheLine = (): DistributionLine[] => {
    if (!tithe) return [];
    const parts = partsInActiveAccounts(previous?.find((line) => line.lineItemId === tithe.id)?.parts ?? [], accounts);
    const accountId = (parts.find((part) => part.amount > 0n) ?? parts[0])?.accountId ?? cash?.id;
    return [
      {
        id: newId(),
        lineItemId: tithe.id,
        concept: '',
        ministryId: null,
        parts: accountId ? [{ accountId, amount: titheProposal }] : [],
      },
    ];
  };
  const first = titheLine();

  if (!previous) {
    return [
      ...first,
      ...lineItems
        .filter(passes)
        .sort(byCatalogOrder)
        .map((item) => ({
          id: newId(),
          lineItemId: item.id,
          concept: '',
          ministryId: item.type === 'PAYMENT' ? item.ministryId : null,
          parts: cash ? [{ accountId: cash.id, amount: 0n }] : [],
        })),
    ];
  }

  const rest = previous.flatMap((line) => {
    const item = lineItems.find((candidate) => candidate.id === line.lineItemId);
    if (!passes(item)) return [];
    const ministryActive = ministries.some((ministry) => ministry.id === line.ministryId && ministry.active);
    const ministryId = item.type !== 'PAYMENT' ? null : ministryActive ? line.ministryId : item.ministryId;
    return [
      {
        id: newId(),
        lineItemId: item.id,
        concept: line.concept,
        ministryId,
        parts: partsInActiveAccounts(line.parts, accounts),
      },
    ];
  });
  return [...first, ...rest];
}

/**
 * The tithe of tithes has one line per distribution (issue 228): with two, the
 * fund would get it twice. Checked on saving and again on closing, for a
 * distribution saved with two before this rule.
 */
function repeatedTitheRejection(
  lines: readonly Pick<DistributionLine, 'lineItemId'>[],
  lineItems: readonly LineItem[],
): Rejection | null {
  const tithe = lineItems.find((item) => item.kind === 'TITHE_OF_TITHES');
  if (!tithe || lines.filter((line) => line.lineItemId === tithe.id).length < 2) return null;
  return reject(`El reparto solo puede tener una línea de «${tithe.name}»: quite la otra.`);
}

const cleanConcept = (concept: string) => concept.trim().replace(/\s+/g, ' ');

const lowerFirst = (text: string) => text.charAt(0).toLocaleLowerCase('es') + text.slice(1);

/** One line as the treasurer left it, checked against the catalogs. `stored` is the line before, if it was saved. */
function planLine(
  input: DistributionLineInput,
  stored: DistributionLine | undefined,
  { lineItems, accounts, ministries }: DistributionCatalogs,
): { ok: true; line: DistributionLine } | Rejection {
  // The catalogs come from the church of the user: an item of another church is not there.
  const item = lineItems.find((candidate) => candidate.id === input.lineItemId);
  if (!item) return reject('El rubro no existe.');
  // What the line already had stays even if it was deactivated since; only a new choice has to be active.
  const kept = stored?.lineItemId === item.id ? stored : undefined;
  if (!item.active && !kept) return reject(`El rubro «${item.name}» está desactivado: elija otro.`);

  const concept = cleanConcept(input.concept);
  if (concept.length > MAX_CONCEPT_LENGTH) {
    return reject(`El concepto de la línea «${item.name}» debe tener como máximo ${MAX_CONCEPT_LENGTH} caracteres.`);
  }

  // Nómina has a line per person: the concept tells them apart.
  const label = concept || item.name;
  let ministryId: string | null = null;
  if (item.type === 'PAYMENT') {
    ministryId = input.ministryId ?? item.ministryId;
    const ministry = ministries.find((candidate) => candidate.id === ministryId);
    if (!ministry) return reject('El ministerio no existe.');
    if (!ministry.active && kept?.ministryId !== ministry.id)
      return reject(`El ministerio «${ministry.name}» está desactivado: elija otro.`);
  }

  if (input.parts.length === 0) return reject(`Elija la cuenta de la línea «${label}».`);
  const parts: DistributionPart[] = [];
  for (const part of input.parts) {
    const account = accounts.find((candidate) => candidate.id === part.accountId);
    if (!account) return reject('La cuenta no existe.');
    if (!account.active && !kept?.parts.some((before) => before.accountId === account.id)) {
      return reject(`La cuenta «${account.name}» está desactivada: elija otra.`);
    }
    if (parts.some((other) => other.accountId === account.id)) return reject(`La línea «${label}» ya tiene una parte en ${account.name}.`);
    const amount = part.amount.trim() ? parsePesos(part.amount, { allowZero: true }) : ({ ok: true, cents: 0n } as const);
    if (!amount.ok) return reject(`${label}: ${lowerFirst(amount.errors[0])}`);
    parts.push({ accountId: account.id, amount: amount.cents });
  }

  return {
    ok: true,
    line: { id: input.id, lineItemId: item.id, concept, ministryId, parts },
  };
}

const sameLine = (a: DistributionLine, b: DistributionLine) =>
  JSON.stringify(distributionLineSnapshot(a)) === JSON.stringify(distributionLineSnapshot(b));

/**
 * The distribution as the treasurer leaves it (stories 15, 18, 19 and 25),
 * kept while the reconciliation is open: every line, in its order, and which
 * ones were added, changed or removed against `stored`, for the audit log.
 * A line in zero is kept: it creates nothing, but it stays in the template.
 * `elsewhere` are the ids of the input that are lines of another reconciliation.
 */
export function planDistribution(
  reconciliation: Pick<Reconciliation, 'status' | 'opening'> | null,
  stored: readonly DistributionLine[],
  input: readonly DistributionLineInput[],
  catalogs: DistributionCatalogs,
  elsewhere: ReadonlySet<string> = new Set(),
): DistributionPlan {
  const rejection = openRejection(reconciliation);
  if (rejection) return rejection;
  if (reconciliation!.opening) return reject('La conciliación de los saldos iniciales no tiene reparto.');
  if (input.length > MAX_DISTRIBUTION_LINES) return reject(`El reparto no puede tener más de ${MAX_DISTRIBUTION_LINES} líneas.`);
  const ids = input.map((line) => line.id);
  if (ids.some((id) => !isLineId(id)) || new Set(ids).size !== ids.length) return reject('La línea no existe.');
  if (ids.some((id) => elsewhere.has(id))) return reject(LINE_ELSEWHERE);

  const before = new Map(stored.map((line) => [line.id, line]));
  const lines: DistributionLine[] = [];
  for (const line of input) {
    const planned = planLine(line, before.get(line.id), catalogs);
    if (!planned.ok) return planned;
    lines.push(planned.line);
  }
  const repeated = repeatedTitheRejection(lines, catalogs.lineItems);
  if (repeated) return repeated;

  const added = lines.filter((line) => !before.has(line.id));
  const changed = lines.flatMap((after) => {
    const was = before.get(after.id);
    return was && !sameLine(was, after) ? [{ before: was, after }] : [];
  });
  const removed = stored.filter((line) => !ids.includes(line.id));
  return { ok: true, lines, added, changed, removed };
}

/** A line of Otros gastos with money needs its concept: it is for something that happens once. Never blocks saving. */
export function conceptMissing(line: Pick<DistributionLine, 'concept' | 'parts'>, item: Pick<LineItem, 'kind'> | undefined): boolean {
  return item?.kind === 'OTHER_EXPENSES' && !line.concept.trim() && lineTotal(line) > 0n;
}

/** A line as the audit log keeps it: ids and amounts, with the account and amount flat while it has one part. */
export type DistributionLineSnapshot = {
  lineId: string;
  lineItemId: string;
  concept: string;
  ministryId: string | null;
  accountId?: string;
  amount?: string;
  parts?: { accountId: string; amount: string }[];
};

export function distributionLineSnapshot(line: DistributionLine): DistributionLineSnapshot {
  const { id: lineId, lineItemId, concept, ministryId, parts } = line;
  const money =
    parts.length === 1
      ? {
          accountId: parts[0].accountId,
          amount: decimalFromCents(parts[0].amount),
        }
      : {
          parts: parts.map((part) => ({
            accountId: part.accountId,
            amount: decimalFromCents(part.amount),
          })),
        };
  return { lineId, lineItemId, concept, ministryId, ...money };
}

export const CONCEPT_BEFORE_CLOSING = (name: string) => `Escriba el concepto de la línea de ${name} antes de cerrar: es obligatorio.`;

/**
 * The entries the closing records from the distribution (issue 165, story
 * 26): each part with money of each line, dated the day of the meeting. A
 * payment is an expense of the fund General with the line item, the ministry
 * and the concept of its line; a transfer, a transfer between funds from the
 * General to the fund of its line item. Both stay in the account of the part
 * and point to their line. A line or a part in zero creates nothing. What the
 * line kept after its line item, ministry or account was deactivated goes
 * through; a transfer to a fund deactivated since does not, as that fund takes
 * no money. Two lines of the tithe of tithes record nothing.
 */
export function distributionEntries(
  lines: readonly DistributionLine[],
  catalogs: { funds: readonly Fund[]; lineItems: readonly LineItem[] },
  meeting: Pick<Reconciliation, 'meetingDate'>,
): { ok: true; entries: PlannedEntry[] } | Rejection {
  const general = generalFund(catalogs.funds);
  if (!general) return reject('La iglesia no tiene fondo General.');
  const repeated = repeatedTitheRejection(lines, catalogs.lineItems);
  if (repeated) return repeated;
  const entries: PlannedEntry[] = [];
  for (const line of lines) {
    const parts = line.parts.filter((part) => part.amount > 0n);
    if (parts.length === 0) continue;
    const item = catalogs.lineItems.find((candidate) => candidate.id === line.lineItemId);
    if (!item) return reject('El rubro no existe.');
    const concept = line.concept || item.name;
    if (item.kind === 'OTHER_EXPENSES' && !line.concept) return reject(CONCEPT_BEFORE_CLOSING(item.name));

    const common = {
      date: meeting.meetingDate,
      concept,
      fundId: general.id,
      toAccountId: null,
      memberId: null,
      relatedParty: false,
      distributionLineId: line.id,
    };
    if (item.type === 'TRANSFER') {
      const fund = catalogs.funds.find((candidate) => candidate.id === item.toFundId);
      if (!fund) return reject(`El fondo de destino de la línea «${concept}» no existe.`);
      if (!fund.active) {
        return reject(`La línea «${concept}» traslada al fondo «${fund.name}», que está desactivado: déjela en cero o quítela del reparto.`);
      }
      for (const part of parts) {
        entries.push({
          type: 'FUND_TRANSFER',
          ...common,
          amount: part.amount,
          accountId: part.accountId,
          toFundId: fund.id,
          ministryId: null,
          lineItemId: null,
        });
      }
    } else {
      for (const part of parts) {
        entries.push({
          type: 'EXPENSE',
          ...common,
          amount: part.amount,
          accountId: part.accountId,
          toFundId: null,
          ministryId: line.ministryId ?? item.ministryId,
          lineItemId: item.id,
        });
      }
    }
  }
  return { ok: true, entries };
}
