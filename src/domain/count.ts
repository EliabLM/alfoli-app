import { cashAccount, type MoneyAccount } from './accounts';
import type { Fund, Rejection } from './funds';
import { bookAmount, incomeKind, type Entry } from './ledger';
import { formatPesos, parsePesos, type Cents } from './money';
import { openRejection, type Reconciliation } from './reconciliation';

const NOTHING = /^[\s$0.]*$/;

export function planCountedCash(
  meeting: Pick<Reconciliation, 'status' | 'opening'> | null,
  amount: string,
): { ok: true; amount: Cents } | Rejection {
  const rejection = openRejection(meeting);
  if (rejection) return rejection;
  if (meeting?.opening) return { ok: false, errors: ['La conciliación de los saldos iniciales no tiene conteo.'] };
  if (NOTHING.test(amount)) return { ok: false, errors: ['Escriba el total de billetes.'] };
  const parsed = parsePesos(amount);
  return parsed.ok ? { ok: true, amount: parsed.cents } : parsed;
}

export type CountedCash = {
  counted: Cents | null;
  envelopes: Cents;
  offerings: Cents;
  others: { total: Cents; names: string[] };
  reversals: Cents;
  registered: Cents;
  status: 'UNNOTED' | 'SQUARE' | 'MISSING' | 'EXTRA';
  difference: Cents | null;
};

export function countedCashCheck(
  funds: readonly Fund[],
  taken: readonly Entry[],
  counted: Cents | null,
  accounts: readonly MoneyAccount[],
): CountedCash {
  const cash = cashAccount(accounts)?.id;
  const byId = new Map(funds.map((fund) => [fund.id, fund]));
  let envelopes = 0n;
  let offerings = 0n;
  let reversals = 0n;
  const others = { total: 0n, names: [] as string[] };
  for (const entry of taken) {
    if (entry.accountId !== cash) continue;
    if (entry.type === 'REVERSAL' && entry.reversedType === 'INCOME') reversals += bookAmount(entry);
    if (entry.type !== 'INCOME') continue;
    const fund = byId.get(entry.fundId);
    if (incomeKind(entry) === 'TITHE') envelopes += entry.amount;
    else if (incomeKind(entry) === 'OFFERING') offerings += entry.amount;
    else {
      others.total += entry.amount;
      others.names.push(`${entry.concept} · ${fund?.name ?? ''}`);
    }
  }
  const registered = envelopes + offerings + others.total + reversals;
  const difference = counted ? counted - registered : null;
  const status = difference === null ? 'UNNOTED' : difference === 0n ? 'SQUARE' : difference > 0n ? 'MISSING' : 'EXTRA';
  return { counted, envelopes, offerings, others, reversals, registered, status, difference };
}

export function countedCashMessage({ status, difference }: Pick<CountedCash, 'status' | 'difference'>): {
  title: string;
  text: string;
} {
  switch (status) {
    case 'SQUARE':
      return { title: 'Cuadra', text: 'Los billetes contados coinciden con lo registrado en efectivo.' };
    case 'MISSING':
      return {
        title: `Faltan ${formatPesos(difference!)} por registrar`,
        text: 'Contó más billetes de los que hay registrados. Revise si falta un sobre o una ofrenda.',
      };
    case 'EXTRA':
      return {
        title: `Sobran ${formatPesos(-difference!)}`,
        text: 'Hay más registrado en efectivo que billetes contados. Revise los montos.',
      };
    default:
      return { title: 'Anote el efectivo contado', text: 'Escriba el total de billetes que contó para saber si registró todo.' };
  }
}
