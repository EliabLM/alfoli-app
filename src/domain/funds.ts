import { formatPesos, parsePesos, type Cents } from './money';

export type FundKind = 'REGULAR' | 'TITHE_OF_TITHES' | 'GENERAL' | 'RETIRED';

export type Fund = {
  id: string;
  name: string;
  kind: FundKind;
  active: boolean;
  restricted: boolean;
};

export type NewFund = Omit<Fund, 'id'>;

export type Rejection = { ok: false; errors: string[] };
export type NewFundResult = { ok: true; fund: NewFund; openingBalance: Cents | null } | Rejection;
export type FundChangeResult = { ok: true; before: Fund; after: Fund } | Rejection;

export const MAX_FUND_NAME_LENGTH = 60;

export const FUND_NAME_TAKEN = 'Ya hay un fondo con ese nombre. Use otro.';

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export const plainName = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');

function nameError(funds: readonly Fund[], name: string, selfId?: string): string | null {
  if (!name) return 'Falta el nombre del fondo.';
  if (name.length > MAX_FUND_NAME_LENGTH) {
    return `El nombre del fondo debe tener como máximo ${MAX_FUND_NAME_LENGTH} caracteres.`;
  }
  const taken = funds.some((fund) => fund.id !== selfId && plainName(fund.name) === plainName(name));
  return taken ? FUND_NAME_TAKEN : null;
}

export function planNewFund(
  funds: readonly Fund[],
  input: { name: string; restricted?: boolean; openingBalance?: string },
): NewFundResult {
  const name = cleanName(input.name);
  const error = nameError(funds, name);
  if (error) return reject(error);
  const opening = parseOpeningBalance(input.openingBalance ?? '');
  if (!opening.ok) return opening;
  const fund: NewFund = { name, kind: 'REGULAR', active: true, restricted: input.restricted ?? false };
  return { ok: true, fund, openingBalance: opening.cents };
}

function parseOpeningBalance(text: string): { ok: true; cents: Cents | null } | Rejection {
  if (!text.trim()) return { ok: true, cents: null };
  const amount = parsePesos(text, { allowZero: true });
  if (!amount.ok) return reject('El saldo inicial debe ser en pesos enteros, como 150.000.');
  return { ok: true, cents: amount.cents || null };
}

export function planFundRename(funds: readonly Fund[], fundId: string, newName: string): FundChangeResult {
  const fund = findFund(funds, fundId);
  if (!fund) return reject('El fondo no existe.');
  const name = cleanName(newName);
  const error = nameError(funds, name, fund.id);
  if (error) return reject(error);
  return { ok: true, before: fund, after: { ...fund, name } };
}

function findFund(funds: readonly Fund[], fundId: string): Fund | null {
  return funds.find((fund) => fund.id === fundId) ?? null;
}

export function planFundActive(
  funds: readonly Fund[],
  fundId: string,
  active: boolean,
  balance: Cents,
): FundChangeResult {
  const fund = findFund(funds, fundId);
  if (!fund) return reject('El fondo no existe.');
  if (active && fund.kind === 'RETIRED') {
    return reject(`El fondo ${fund.name} se retiró al juntar los diezmos y las ofrendas en el fondo General: no se puede activar.`);
  }
  if (!active && fund.kind !== 'REGULAR') return reject(`El fondo ${fund.name} no se puede desactivar.`);
  const refusal = !active && fund.active ? deactivationRefusal(balance) : null;
  if (refusal) return reject(refusal);
  return { ok: true, before: fund, after: { ...fund, active } };
}

export function deactivationRefusal(balance: Cents): string | null {
  if (balance > 0n) {
    return `No se puede desactivar: el fondo tiene ${formatPesos(balance)}. Cuando sus salidas lo dejen en $0, podrá desactivarlo.`;
  }
  if (balance < 0n) {
    return `No se puede desactivar: el fondo está en ${formatPesos(balance)}. Corrija sus salidas hasta dejarlo en $0 y podrá desactivarlo.`;
  }
  return null;
}

export function planFundRestricted(funds: readonly Fund[], fundId: string, restricted: boolean): FundChangeResult {
  const fund = findFund(funds, fundId);
  if (!fund) return reject('El fondo no existe.');
  return { ok: true, before: fund, after: { ...fund, restricted } };
}

export function planFundDeletion(
  funds: readonly Fund[],
  fundId: string,
  usage: { entryCount: number; destinationOf?: readonly string[] },
): { ok: true; fund: Fund } | Rejection {
  const fund = findFund(funds, fundId);
  if (!fund) return reject('El fondo no existe.');
  if (fund.kind !== 'REGULAR') return reject(`El fondo ${fund.name} no se puede borrar.`);
  if (usage.entryCount > 0) {
    return reject(`El fondo «${fund.name}» tiene movimientos: no se puede borrar, solo desactivar.`);
  }
  if (usage.destinationOf?.length) {
    const lineItems = usage.destinationOf.map((name) => `«${name}»`).join(', ');
    return reject(`El fondo «${fund.name}» es el destino de ${lineItems}: no se puede borrar, solo desactivar.`);
  }
  return { ok: true, fund };
}
