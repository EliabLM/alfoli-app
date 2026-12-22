import { cashAccount, type MoneyAccount } from './accounts';
import type { CatalogItem } from './catalog';
import type { Fund, Rejection } from './funds';
import type { LineItemType } from './line-items';
import type { Member } from './members';
import { groupPesos, parsePesos, type Cents } from './money';

export type EntryType = 'INCOME' | 'EXPENSE' | 'FUND_TRANSFER' | 'ACCOUNT_TRANSFER' | 'OPENING_BALANCE' | 'REVERSAL';

export type ReversibleType = Exclude<EntryType, 'REVERSAL'>;

export type Entry = {
  id: string;
  type: EntryType;
  date: string;
  concept: string;
  amount: Cents;
  fundId: string;
  accountId: string;
  toAccountId: string | null;
  toFundId: string | null;
  memberId: string | null;
  anonymous?: boolean;
  incomeClass?: IncomeClass | null;
  ministryId: string | null;
  lineItemId: string | null;
  relatedParty: boolean;
  recordedAt: Date;
  reconciliationId?: string | null;
  reversesId?: string | null;
  reversedType?: ReversibleType | null;
  reversalReason?: string | null;
  distributionLineId?: string | null;
};

export type PlannedEntry = Omit<Entry, 'id' | 'recordedAt'>;

export type IncomeInput = {
  date: string;
  concept: string;
  amount: string;
  fundId: string;
  accountId: string;
  memberId?: string;
  anonymous?: boolean;
  incomeClass?: string;
};

type IncomeKind = 'TITHE' | 'OFFERING' | 'OTHER';

export type IncomeClass = Exclude<IncomeKind, 'OTHER'>;

export function incomeKind(entry: Pick<Entry, 'incomeClass'>): IncomeKind {
  return entry.incomeClass ?? 'OTHER';
}

export const generalFund = (funds: readonly Fund[]): Fund | undefined => funds.find((fund) => fund.kind === 'GENERAL');

export const isIncomeClass = (value: string): value is IncomeClass => value === 'TITHE' || value === 'OFFERING';

export function isCashOffering(entry: Pick<Entry, 'type' | 'accountId' | 'incomeClass'>, accounts: readonly MoneyAccount[]): boolean {
  return entry.type === 'INCOME' && entry.accountId === cashAccount(accounts)?.id && entry.incomeClass === 'OFFERING';
}

const DEFAULT_CONCEPT: Record<IncomeKind, string> = { TITHE: 'Diezmo', OFFERING: 'Ofrenda', OTHER: '' };

export const ANONYMOUS_TITHE = 'Diezmo anónimo';

export function titheConcept(concept: string, anonymous: boolean): string {
  const written = concept.trim();
  if (written && written !== DEFAULT_CONCEPT.TITHE && written !== ANONYMOUS_TITHE) return concept;
  return anonymous ? ANONYMOUS_TITHE : DEFAULT_CONCEPT.TITHE;
}

export function conceptForKind(concept: string, previous: IncomeKind | null, next: IncomeKind): string {
  const written = concept.trim();
  const auto = previous ? DEFAULT_CONCEPT[previous] : '';
  const wasAnonymous = written === ANONYMOUS_TITHE && previous === 'TITHE';
  if (written && written !== auto && !wasAnonymous) return concept;
  return DEFAULT_CONCEPT[next];
}

export type ExpenseInput = IncomeInput & { ministryId: string; lineItemId: string; relatedParty: boolean };

export const MAX_CONCEPT_LENGTH = 200;

export function isCalendarDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

type Basics = Pick<PlannedEntry, 'date' | 'concept' | 'amount'>;

function checkBasics(
  input: Pick<IncomeInput, 'date' | 'concept' | 'amount'>,
  errors: string[],
  defaultConcept = '',
): Basics | null {
  const date = input.date.trim();
  if (!isCalendarDate(date)) errors.push('La fecha no es válida.');

  const concept = input.concept.trim().replace(/\s+/g, ' ') || defaultConcept;
  if (!concept) errors.push('Falta el concepto.');
  else if (concept.length > MAX_CONCEPT_LENGTH) {
    errors.push(`El concepto debe tener como máximo ${MAX_CONCEPT_LENGTH} caracteres.`);
  }

  const amount = parsePesos(input.amount);
  if (!amount.ok) errors.push(...amount.errors);

  return errors.length === 0 && amount.ok ? { date, concept, amount: amount.cents } : null;
}

type GeneralOnly = { error: string; keep?: string };

export const INCOME_IN_GENERAL = 'El ingreso va al fondo General: un fondo apartado solo recibe plata del reparto.';
export const EXPENSE_FROM_GENERAL =
  'El gasto sale del fondo General: lo que sale de un fondo apartado es una salida, en el libro del fondo.';
export const TRANSFER_IN_GENERAL =
  'El traslado entre cuentas es del fondo General: la plata de un fondo apartado no está en una cuenta.';

const outsideGeneral = (fund: Fund | undefined, rule: GeneralOnly | undefined): boolean =>
  Boolean(rule && fund && fund.kind !== 'GENERAL' && fund.id !== rule.keep);

function checkFund(funds: readonly Fund[], id: string, errors: string[], which = '', rule?: GeneralOnly): Fund | null {
  const suffix = which ? ` ${which}` : '';
  const fund = funds.find((candidate) => candidate.id === id);
  if (!id) errors.push(`Elija el fondo${suffix}.`);
  else if (!fund) errors.push(`El fondo${suffix} no existe.`);
  else if (outsideGeneral(fund, rule)) errors.push(rule!.error);
  else if (!fund.active) errors.push(`El fondo «${fund.name}» está inactivo: actívelo o elija otro.`);
  else return fund;
  return null;
}

const NO_ACCOUNT_ERROR = 'Elija la cuenta.';

function checkAccount(accounts: readonly MoneyAccount[], id: string, errors: string[], which = ''): MoneyAccount | null {
  const suffix = which ? ` ${which}` : '';
  const account = accounts.find((candidate) => candidate.id === id);
  if (!id) errors.push(`Elija la cuenta${suffix}.`);
  else if (!account) errors.push(`La cuenta${suffix} no existe.`);
  else if (!account.active) errors.push(`La cuenta «${account.name}» está desactivada: reactívela o elija otra.`);
  else return account;
  return null;
}

const inAccount = (account: MoneyAccount) => ({ accountId: account.id, toAccountId: null });

export type EntryCatalogs = { funds: readonly Fund[]; accounts: readonly MoneyAccount[] };

type Checked = {
  errors: string[];
  common: Pick<PlannedEntry, 'date' | 'concept' | 'amount' | 'fundId' | 'accountId' | 'toAccountId'> | null;
};

function checkMovement(catalogs: EntryCatalogs, input: IncomeInput, rule: GeneralOnly, defaultConcept = ''): Checked {
  const errors: string[] = [];
  const basics = checkBasics(input, errors, defaultConcept);
  const fund = checkFund(catalogs.funds, input.fundId, errors, '', rule);
  const account = checkAccount(catalogs.accounts, input.accountId, errors);

  if (errors.length > 0 || !basics || !fund || !account) return { errors, common: null };
  return { errors, common: { ...basics, fundId: fund.id, ...inAccount(account) } };
}

const NO_GIVER_ERROR = 'Elija el miembro o marque Anónimo.';

const NO_CLASS_ERROR = 'Elija Diezmo u Ofrenda.';

function memberError(members: readonly Member[], memberId: string): string[] {
  const member = members.find((candidate) => candidate.id === memberId);
  if (!member) return ['El miembro no existe.'];
  return member.active ? [] : [`El miembro «${member.name}» está inactivo: actívelo o elija otro.`];
}

export function planIncome(
  catalogs: EntryCatalogs & { members?: readonly Member[] },
  input: IncomeInput,
  keepFundId?: string,
): { ok: true; entry: PlannedEntry } | Rejection {
  const { funds, members = [] } = catalogs;
  const anonymous = input.anonymous === true;
  const typed = input.incomeClass?.trim() ?? '';
  const incomeClass = isIncomeClass(typed) ? typed : null;
  const kind = incomeKind({ incomeClass });
  const concept = kind === 'TITHE' ? titheConcept(input.concept, anonymous) : input.concept;
  const rule = { error: INCOME_IN_GENERAL, keep: keepFundId };
  const { errors, common } = checkMovement(catalogs, { ...input, concept }, rule, DEFAULT_CONCEPT[kind]);

  const fund = funds.find((candidate) => candidate.id === input.fundId);
  const memberId = input.memberId?.trim() || null;
  if (fund?.active && !outsideGeneral(fund, rule)) {
    if (fund.kind === 'GENERAL' ? !incomeClass : typed) {
      errors.push(fund.kind === 'GENERAL' ? NO_CLASS_ERROR : 'El diezmo y la ofrenda van al fondo General.');
    } else if (anonymous && kind !== 'TITHE') {
      errors.push('Solo un diezmo puede ser anónimo.');
    } else if (kind === 'TITHE') {
      if (anonymous) {
        if (memberId) errors.push('Un diezmo anónimo no lleva miembro.');
      } else if (!memberId) {
        errors.push(NO_GIVER_ERROR);
      } else {
        errors.push(...memberError(members, memberId));
      }
    } else if (memberId) {
      errors.push(...(kind === 'OFFERING' ? memberError(members, memberId) : ['Solo el diezmo y la ofrenda llevan miembro.']));
    }
  }

  if (errors.length > 0 || !common) return { ok: false, errors };
  return {
    ok: true,
    entry: {
      type: 'INCOME',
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

function catalogError(noun: 'ministerio' | 'rubro', items: readonly CatalogItem[], id: string): string | null {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) return `El ${noun} no existe.`;
  return item.active ? null : `El ${noun} «${item.name}» está inactivo: actívelo o elija otro.`;
}

type ExpenseLineItem = CatalogItem & { type?: LineItemType };

export function planExpense(
  catalogs: EntryCatalogs & { ministries: readonly CatalogItem[]; lineItems: readonly ExpenseLineItem[] },
  input: ExpenseInput,
  keepFundId?: string,
): { ok: true; entry: PlannedEntry } | Rejection {
  const { errors, common } = checkMovement(catalogs, input, { error: EXPENSE_FROM_GENERAL, keep: keepFundId });

  if (!input.ministryId) errors.push('Elija el ministerio.');
  else {
    const error = catalogError('ministerio', catalogs.ministries, input.ministryId);
    if (error) errors.push(error);
  }
  if (input.lineItemId) {
    const error = catalogError('rubro', catalogs.lineItems, input.lineItemId);
    const chosen = catalogs.lineItems.find((candidate) => candidate.id === input.lineItemId);
    if (error) errors.push(error);
    else if (chosen?.type === 'TRANSFER') {
      errors.push(`El rubro «${chosen.name}» traslada a un fondo: en un gasto elija un rubro de pago.`);
    }
  }

  if (errors.length > 0 || !common) return { ok: false, errors };
  return {
    ok: true,
    entry: {
      type: 'EXPENSE',
      ...common,
      toFundId: null,
      memberId: null,
      ministryId: input.ministryId,
      lineItemId: input.lineItemId || null,
      relatedParty: input.relatedParty,
    },
  };
}

export type AccountTransferInput = {
  date: string;
  concept: string;
  amount: string;
  fundId: string;
  fromAccountId: string;
  toAccountId: string;
};

export const ACCOUNT_TRANSFER_CONCEPT = 'Traslado entre cuentas';

export function planAccountTransfer(catalogs: EntryCatalogs, input: AccountTransferInput): { ok: true; entry: PlannedEntry } | Rejection {
  const errors: string[] = [];
  const basics = checkBasics(input, errors, ACCOUNT_TRANSFER_CONCEPT);
  const fund = checkFund(catalogs.funds, input.fundId, errors, '', { error: TRANSFER_IN_GENERAL });
  const from = checkAccount(catalogs.accounts, input.fromAccountId, errors, 'de origen');
  const to = checkAccount(catalogs.accounts, input.toAccountId, errors, 'de destino');
  if (from && to && from.id === to.id) errors.push('La cuenta de origen y la de destino deben ser distintas.');

  if (errors.length > 0 || !basics || !fund || !from || !to) return { ok: false, errors };
  return {
    ok: true,
    entry: {
      type: 'ACCOUNT_TRANSFER',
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

export function entryInput(entry: Entry): ExpenseInput {
  return {
    date: entry.date,
    concept: entry.concept,
    amount: groupPesos((entry.amount / 100n).toString()),
    fundId: entry.fundId,
    accountId: entry.accountId,
    memberId: entry.memberId ?? '',
    ...(entry.anonymous && { anonymous: true }),
    incomeClass: entry.incomeClass ?? '',
    ministryId: entry.ministryId ?? '',
    lineItemId: entry.lineItemId ?? '',
    relatedParty: entry.relatedParty,
  };
}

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
  if (entry.type === 'REVERSAL') return { ok: false, errors: ['Una anulación no se edita: si hay un error, bórrela y anule de nuevo.'] };
  if (entry.type === 'OPENING_BALANCE') {
    return { ok: false, errors: ['Un saldo inicial no se edita aquí: corríjalo en la conciliación.'] };
  }
  const keep = <T extends { id: string; active: boolean }>(items: readonly T[], id: string | null): T[] =>
    items.map((item) => (item.id === id && id !== null ? { ...item, active: true } : item));
  const current = {
    funds: keep(catalogs.funds, entry.fundId),
    accounts: keep(catalogs.accounts, entry.accountId),
    members: keep(catalogs.members, entry.memberId),
    ministries: keep(catalogs.ministries, entry.ministryId),
    lineItems: keep(catalogs.lineItems, entry.lineItemId),
  };
  if (entry.type === 'INCOME') return planIncome(current, input, entry.fundId);
  if (entry.type === 'EXPENSE') return planExpense(current, input, entry.fundId);
  return { ok: false, errors: ['Un traslado no se edita: bórrelo y regístrelo de nuevo.'] };
}

function reconciledRejection(entry: Entry): Rejection | null {
  return entry.reconciliationId
    ? { ok: false, errors: ['El movimiento ya está conciliado: no se edita ni se borra, solo se anula.'] }
    : null;
}

export function planDelete(entry: Entry): { ok: true } | Rejection {
  return reconciledRejection(entry) ?? { ok: true };
}

export const MAX_REASON_LENGTH = 500;

const REVERSAL_PREFIX = 'Anulación: ';

export function reversedConcept(concept: string): string {
  return concept.startsWith(REVERSAL_PREFIX) ? concept.slice(REVERSAL_PREFIX.length) : concept;
}

export function reversedTitle({ concept, memberName, anonymous }: Pick<LedgerRow, 'concept' | 'memberName' | 'anonymous'>): string {
  const original = reversedConcept(concept);
  if (memberName) return `${original} · ${memberName}`;
  return anonymous ? `${titheConcept(original, false)} · Anónimo` : original;
}

export function planReversal(
  entries: readonly Entry[],
  original: Entry,
  input: { reason: string; date: string },
): { ok: true; entry: PlannedEntry } | Rejection {
  const reject = (error: string): Rejection => ({ ok: false, errors: [error] });
  if (original.type === 'REVERSAL') return reject('Una anulación no se anula: registre de nuevo el movimiento.');
  if (!original.reconciliationId) return reject('El movimiento está pendiente: no se anula, se edita o se borra.');
  if (entries.some((entry) => entry.reversesId === original.id)) return reject('El movimiento ya está anulado.');
  const reason = input.reason.trim().replace(/\s+/g, ' ');
  if (!reason) return reject('Escriba el motivo de la anulación.');
  if (reason.length > MAX_REASON_LENGTH) return reject(`El motivo debe tener como máximo ${MAX_REASON_LENGTH} caracteres.`);

  const { fundId, accountId, toAccountId, toFundId, memberId, ministryId, lineItemId, relatedParty, amount, incomeClass } = original;
  return {
    ok: true,
    entry: {
      type: 'REVERSAL',
      date: input.date,
      concept: `${REVERSAL_PREFIX}${original.concept}`.slice(0, MAX_CONCEPT_LENGTH),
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

export function entryTitle({ concept, memberName, anonymous }: Pick<LedgerRow, 'concept' | 'memberName' | 'anonymous'>): string {
  if (memberName) return `${concept} · ${memberName}`;
  return anonymous && !concept.includes(ANONYMOUS_TITHE) ? `${concept} · ${ANONYMOUS_TITHE}` : concept;
}

export type LedgerRow = {
  id: string;
  type: EntryType;
  date: string;
  concept: string;
  fundId: string;
  fundName: string;
  incomeClass?: IncomeClass | null;
  toFundId: string | null;
  accountId: string;
  accountName: string;
  ministryId: string | null;
  ministryName: string | null;
  lineItemId: string | null;
  lineItemName: string | null;
  relatedParty: boolean;
  amount: Cents;
  transfer: { toFundName: string | null; toAccountId: string | null; toAccountName: string | null } | null;
  income: Cents | null;
  expense: Cents | null;
  net: Cents;
  memberId: string | null;
  memberName: string | null;
  anonymous: boolean;
  balance: Cents;
  reconciled: boolean;
  reversal: { reason: string } | null;
  reversed: boolean;
  reversedOn?: string | null;
  reversible: boolean;
  unsent?: true;
};

export type Ledger = {
  rows: LedgerRow[];
  byAccount: { accountId: string; name: string; active: boolean; balance: Cents }[];
  total: Cents;
  relatedParty: { rows: LedgerRow[]; total: Cents };
};

type Effect = { fundId: string; accountId: string; amount: Cents };

function direction(entry: Pick<Entry, 'type' | 'reversedType' | 'amount'>): { type: ReversibleType; amount: Cents } {
  if (entry.type !== 'REVERSAL') return { type: entry.type, amount: entry.amount };
  return { type: entry.reversedType!, amount: -entry.amount };
}

function effects(entry: PlannedEntry): Effect[] {
  const { fundId, accountId } = entry;
  const { type, amount } = direction(entry);
  switch (type) {
    case 'INCOME':
    case 'OPENING_BALANCE':
      return [{ fundId, accountId, amount }];
    case 'EXPENSE':
      return [{ fundId, accountId, amount: -amount }];
    case 'FUND_TRANSFER':
      return [
        { fundId, accountId, amount: -amount },
        { fundId: entry.toFundId ?? fundId, accountId, amount },
      ];
    case 'ACCOUNT_TRANSFER':
      return [
        { fundId, accountId, amount: -amount },
        { fundId, accountId: entry.toAccountId ?? accountId, amount },
      ];
  }
}

export function fundBalances(entries: readonly PlannedEntry[]): Map<string, Cents> {
  const balances = new Map<string, Cents>();
  for (const entry of entries) {
    for (const effect of effects(entry)) {
      balances.set(effect.fundId, (balances.get(effect.fundId) ?? 0n) + effect.amount);
    }
  }
  return balances;
}

export function accountBalances(entries: readonly PlannedEntry[], fundId?: string): Map<string, Cents> {
  const balances = new Map<string, Cents>();
  for (const entry of entries) {
    for (const effect of effects(entry)) {
      if (fundId && effect.fundId !== fundId) continue;
      balances.set(effect.accountId, (balances.get(effect.accountId) ?? 0n) + effect.amount);
    }
  }
  return balances;
}

export function bookAmount(entry: Pick<Entry, 'type' | 'reversedType' | 'amount'>): Cents {
  const { type, amount } = direction(entry);
  switch (type) {
    case 'INCOME':
    case 'OPENING_BALANCE':
      return amount;
    case 'EXPENSE':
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

export function ledger(
  funds: readonly Fund[],
  entries: readonly Entry[],
  names: {
    ministries?: readonly CatalogItem[];
    lineItems?: readonly CatalogItem[];
    members?: readonly Member[];
    accounts?: readonly MoneyAccount[];
    fundId?: string;
  } = {},
): Ledger {
  const { fundId: only } = names;
  const net = (entry: Entry): Cents =>
    only ? effects(entry).reduce((sum, effect) => (effect.fundId === only ? sum + effect.amount : sum), 0n) : bookAmount(entry);
  const moves = (entry: Entry) => !only || effects(entry).some((effect) => effect.fundId === only);
  const accountBalance = accountBalances(entries, only);
  const accounts = names.accounts ?? [];
  const fundName = new Map(funds.map((fund) => [fund.id, fund.name]));
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const ministryName = new Map((names.ministries ?? []).map((item) => [item.id, item.name]));
  const lineItemName = new Map((names.lineItems ?? []).map((item) => [item.id, item.name]));
  const memberName = new Map((names.members ?? []).map((member) => [member.id, member.name]));

  const reversedOn = new Map(entries.flatMap((entry) => (entry.reversesId ? [[entry.reversesId, entry.date] as const] : [])));

  let total = 0n;
  const rows = entries.filter(moves).sort(byRealDate).map((entry): LedgerRow => {
    const amount = net(entry);
    total += amount;
    const { type } = direction(entry);
    const isTransfer = type === 'FUND_TRANSFER' || type === 'ACCOUNT_TRANSFER';
    const isReversal = entry.type === 'REVERSAL';
    const back = isReversal && isTransfer;
    const fundId = (back && entry.toFundId) || entry.fundId;
    const toFundId = back && entry.toFundId ? entry.fundId : entry.toFundId;
    const accountId = (back && entry.toAccountId) || entry.accountId;
    const toAccountId = back && entry.toAccountId ? entry.accountId : entry.toAccountId;
    const reconciled = Boolean(entry.reconciliationId);
    return {
      id: entry.id,
      type: entry.type,
      amount: entry.amount,
      date: entry.date,
      concept: entry.concept,
      fundId,
      fundName: fundName.get(fundId) ?? '',
      ...(entry.incomeClass && { incomeClass: entry.incomeClass }),
      toFundId,
      accountId,
      accountName: accountName.get(accountId) ?? '',
      ministryId: entry.ministryId,
      ministryName: (entry.ministryId && ministryName.get(entry.ministryId)) || null,
      lineItemId: entry.lineItemId,
      lineItemName: (entry.lineItemId && lineItemName.get(entry.lineItemId)) || null,
      relatedParty: entry.relatedParty,
      transfer: isTransfer
        ? {
            toFundName: (toFundId && fundName.get(toFundId)) || null,
            toAccountId,
            toAccountName: (toAccountId && accountName.get(toAccountId)) || null,
          }
        : null,
      income: amount > 0n && type !== 'OPENING_BALANCE' ? amount : null,
      expense: amount < 0n && type !== 'OPENING_BALANCE' ? -amount : null,
      net: amount,
      memberId: entry.memberId,
      memberName: (entry.memberId && memberName.get(entry.memberId)) || null,
      anonymous: entry.anonymous === true,
      balance: total,
      reconciled,
      reversal: isReversal ? { reason: entry.reversalReason ?? '' } : null,
      reversed: reversedOn.has(entry.id),
      ...(reversedOn.has(entry.id) && { reversedOn: reversedOn.get(entry.id) }),
      reversible: reconciled && !isReversal && !reversedOn.has(entry.id),
    };
  });

  const relatedRows = rows.filter((row) => row.relatedParty);

  return {
    rows,
    byAccount: [...accounts.filter((account) => account.active), ...accounts.filter((account) => !account.active)]
      .filter((account) => account.active || (accountBalance.get(account.id) ?? 0n) !== 0n)
      .map((account) => ({ accountId: account.id, name: account.name, active: account.active, balance: accountBalance.get(account.id) ?? 0n })),
    total,
    relatedParty: { rows: relatedRows, total: relatedRows.reduce((sum, row) => sum - row.net, 0n) },
  };
}

export type FormField = 'amount' | 'fund' | 'member' | 'ministry' | 'account' | 'concept';

export function formProblems(
  type: 'INCOME' | 'EXPENSE',
  input: ExpenseInput,
  funds: readonly Fund[],
): Partial<Record<FormField, string>> {
  const problems: Partial<Record<FormField, string>> = {};
  const amount = parsePesos(input.amount);
  if (!amount.ok) {
    const [error] = amount.errors;
    problems.amount = error.startsWith('El monto no puede pasar') ? error : 'Escriba un monto mayor que cero.';
  }

  const fund = funds.find((candidate) => candidate.id === input.fundId);
  const incomeClass = type === 'INCOME' && input.incomeClass && isIncomeClass(input.incomeClass) ? input.incomeClass : null;
  if (!fund || (type === 'INCOME' && fund.kind === 'GENERAL' && !incomeClass)) problems.fund = 'Elija el fondo.';
  const kind = incomeKind({ incomeClass });
  if (kind === 'TITHE' && !input.anonymous && !input.memberId?.trim()) problems.member = NO_GIVER_ERROR;
  if (type === 'EXPENSE' && !input.ministryId) problems.ministry = 'Elija el ministerio que gasta.';
  if (!input.accountId) problems.account = NO_ACCOUNT_ERROR;
  if (!input.concept.trim() && kind === 'OTHER') problems.concept = 'Escriba el concepto.';
  return problems;
}

export type LedgerDay<Row = LedgerRow> = { date: string; rows: Row[] };

export function ledgerByDay<Row extends { date: string }>(rows: readonly Row[]): LedgerDay<Row>[] {
  const days: LedgerDay<Row>[] = [];
  for (const row of [...rows].reverse()) {
    const last = days.at(-1);
    if (last && last.date === row.date) last.rows.push(row);
    else days.push({ date: row.date, rows: [row] });
  }
  return days;
}
