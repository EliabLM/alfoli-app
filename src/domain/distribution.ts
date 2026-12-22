import { cashAccount, type MoneyAccount } from './accounts';
import type { CatalogItem } from './catalog';
import { deactivatedRejection } from './fund-ledger';
import type { Fund, Rejection } from './funds';
import { accountBalances, generalFund, MAX_CONCEPT_LENGTH, type Entry, type PlannedEntry } from './ledger';
import { byCatalogOrder, type LineItem } from './line-items';
import { decimalFromCents, formatPesos, parsePesos, type Cents } from './money';
import { beforeDistribution, openRejection, type Reconciliation } from './reconciliation';
import { titheProposal } from './tithe-of-tithes';

export type DistributionPart = { accountId: string; amount: Cents };

export type DistributionLine = {
  id: string;
  lineItemId: string;
  concept: string;
  ministryId: string | null;
  parts: DistributionPart[];
};

export type AvailableMoney = {
  accountId: string;
  name: string;
  available: Cents;
};

export type DistributionLineItem = LineItem & { toFundName: string | null };

export type OpenDistribution = {
  saved: boolean;
  fromPrevious: boolean;
  lines: DistributionLine[];
  tithes: Cents;
  titheProposal: Cents;
  available: AvailableMoney[];
  lineItems: DistributionLineItem[];
  ministries: CatalogItem[];
  accounts: MoneyAccount[];
};

export type DistributionBase = Pick<OpenDistribution, 'saved' | 'fromPrevious' | 'lineItems' | 'ministries' | 'accounts'>;

export type AccountLeft = AvailableMoney & { distributed: Cents; left: Cents };

export type Overdraft = { accountId: string; missing: Cents; message: string };

export type DistributionSheet = {
  accounts: AccountLeft[];
  overdrafts: Overdraft[];
  available: Cents;
  distributed: Cents;
  left: Cents;
};

export type DistributionCatalogs = {
  lineItems: readonly LineItem[];
  accounts: readonly MoneyAccount[];
  ministries: readonly CatalogItem[];
};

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

export const isLineId = (id: string) => UUID.test(id);

export function generalBalances(funds: readonly Fund[], entries: readonly Entry[]): Map<string, Cents> {
  const general = generalFund(funds);
  return general ? accountBalances(beforeDistribution(entries, null), general.id) : new Map<string, Cents>();
}

export function availableFrom(
  balances: ReadonlyMap<string, Cents>,
  accounts: readonly MoneyAccount[],
  lines: readonly Pick<DistributionLine, 'parts'>[] = [],
): AvailableMoney[] {
  const used = new Set(lines.flatMap((line) => line.parts.map((part) => part.accountId)));
  return accounts
    .filter((account) => account.active || balances.get(account.id) || used.has(account.id))
    .map((account) => ({
      accountId: account.id,
      name: account.name,
      available: balances.get(account.id) ?? 0n,
    }));
}

export function availableMoney(
  funds: readonly Fund[],
  entries: readonly Entry[],
  accounts: readonly MoneyAccount[],
  lines: readonly Pick<DistributionLine, 'parts'>[] = [],
): AvailableMoney[] {
  return availableFrom(generalBalances(funds, entries), accounts, lines);
}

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

export function partAmount(typed: string): Cents {
  const amount = parsePesos(typed, { allowZero: true });
  return amount.ok ? amount.cents : 0n;
}

const lineTotal = (line: Pick<DistributionLine, 'parts'>) => line.parts.reduce((total, part) => total + part.amount, 0n);

function overdraftsOf(accounts: readonly AccountLeft[]): Overdraft[] {
  return accounts
    .filter((account) => account.distributed > 0n && account.left < 0n)
    .map(({ accountId, name, left }) => ({
      accountId,
      missing: -left,
      message: `Faltan ${formatPesos(-left)} en ${name}. Cambie la cuenta de alguna línea o baje un monto.`,
    }));
}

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

export function accountToSplit(parts: readonly Pick<DistributionPart, 'accountId'>[], accounts: readonly MoneyAccount[]): MoneyAccount | undefined {
  return accounts.find((account) => account.active && !parts.some((part) => part.accountId === account.id));
}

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

export function defaultMinistryId(item: Pick<LineItem, 'type' | 'ministryId'>, ministries: readonly CatalogItem[]): string | null {
  if (item.type !== 'PAYMENT') return null;
  if (ministries.some((ministry) => ministry.id === item.ministryId && ministry.active)) return item.ministryId;
  return ministries.find((ministry) => ministry.kind === 'ADMINISTRATION')?.id ?? item.ministryId;
}

export function distributionTemplate(
  previous: readonly DistributionLine[] | null,
  catalogs: DistributionCatalogs,
  newId: () => string,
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
          ministryId: defaultMinistryId(item, ministries),
          parts: cash ? [{ accountId: cash.id, amount: 0n }] : [],
        })),
    ];
  }

  const rest = previous.flatMap((line) => {
    const item = lineItems.find((candidate) => candidate.id === line.lineItemId);
    if (!passes(item)) return [];
    const ministryActive = ministries.some((ministry) => ministry.id === line.ministryId && ministry.active);
    const ministryId = item.type === 'PAYMENT' && ministryActive ? line.ministryId : defaultMinistryId(item, ministries);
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

function repeatedTitheRejection(
  lines: readonly Pick<DistributionLine, 'lineItemId'>[],
  lineItems: readonly LineItem[],
): Rejection | null {
  const tithe = lineItems.find((item) => item.kind === 'TITHE_OF_TITHES');
  if (!tithe || lines.filter((line) => line.lineItemId === tithe.id).length < 2) return null;
  return reject(`El reparto solo puede tener una línea de «${tithe.name}»: quite la otra.`);
}

export const cleanConcept = (concept: string) => concept.trim().replace(/\s+/g, ' ');

const lowerFirst = (text: string) => text.charAt(0).toLocaleLowerCase('es') + text.slice(1);

function planLine(
  input: DistributionLineInput,
  stored: DistributionLine | undefined,
  { lineItems, accounts, ministries }: DistributionCatalogs,
): { ok: true; line: DistributionLine } | Rejection {
  const item = lineItems.find((candidate) => candidate.id === input.lineItemId);
  if (!item) return reject('El rubro no existe.');
  const kept = stored?.lineItemId === item.id ? stored : undefined;
  if (!item.active && !kept) return reject(`El rubro «${item.name}» está desactivado: elija otro.`);

  const concept = cleanConcept(input.concept);
  if (concept.length > MAX_CONCEPT_LENGTH) {
    return reject(`El concepto de la línea «${item.name}» debe tener como máximo ${MAX_CONCEPT_LENGTH} caracteres.`);
  }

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

export function conceptMissing(line: Pick<DistributionLine, 'concept' | 'parts'>, item: Pick<LineItem, 'kind'> | undefined): boolean {
  return item?.kind === 'OTHER_EXPENSES' && !line.concept.trim() && lineTotal(line) > 0n;
}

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

export function distributionEntries(
  lines: readonly DistributionLine[],
  catalogs: { funds: readonly Fund[]; lineItems: readonly LineItem[]; accounts: readonly MoneyAccount[] },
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
  for (const after of entries) {
    const refused = deactivatedRejection(catalogs, { after });
    if (refused) return refused;
  }
  return { ok: true, entries };
}

export function openDistribution(
  base: DistributionBase,
  lines: DistributionLine[],
  balances: ReadonlyMap<string, Cents>,
  entries: readonly Entry[],
): OpenDistribution {
  const { tithes, proposal } = titheProposal(entries);
  return { ...base, lines, tithes, titheProposal: proposal, available: availableFrom(balances, base.accounts, lines) };
}

export function withTitheProposal(
  lines: readonly DistributionLine[],
  lineItems: readonly Pick<LineItem, 'id' | 'kind'>[],
  proposal: Cents,
): DistributionLine[] {
  const tithe = lineItems.find((item) => item.kind === 'TITHE_OF_TITHES');
  return lines.map((line) => {
    const [first] = line.parts;
    if (!tithe || line.lineItemId !== tithe.id || !first) return line;
    return { ...line, parts: [{ ...first, amount: proposal }] };
  });
}

export function distributionText(lines: readonly DistributionLine[]): string {
  if (lines.length === 0) return 'sin líneas';
  const total = lines.reduce((sum, line) => sum + lineTotal(line), 0n);
  return `${lines.length === 1 ? '1 línea' : `${lines.length} líneas`}, ${formatPesos(total)}`;
}
