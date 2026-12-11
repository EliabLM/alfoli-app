/**
 * Rules for the funds catalog (spec #1, stories 10, 11, 12 and 18). Pure: no
 * database or framework. The treasury service loads the funds of the church,
 * asks these functions what to change and saves the result.
 */

import type { Cents } from './money';

/**
 * The kind marks the funds the rules rely on, so they can be renamed: they are
 * found by kind, never by name. GENERAL takes the tithes and the offerings,
 * told apart by the class of the income (issue 162, ADR 0003); TITHE_OF_TITHES
 * is the Diezmo de diezmos. RETIRED are the funds of tithes and of offerings
 * of before, left empty and deactivated for good when they joined in the
 * General.
 */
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
/** `openingBalance` is what the fund already had on paper, or null. */
export type NewFundResult = { ok: true; fund: NewFund; openingBalance: Cents | null } | Rejection;
/** A change to one fund: the service saves `after` and logs both. */
export type FundChangeResult = { ok: true; before: Fund; after: Fund } | Rejection;

export const MAX_FUND_NAME_LENGTH = 60;

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

const sameName = (a: string, b: string) => a.toLocaleLowerCase('es') === b.toLocaleLowerCase('es');

/** Error for a fund name, or null if it can be used. `selfId` is the fund being renamed. */
function nameError(funds: readonly Fund[], name: string, selfId?: string): string | null {
  if (!name) return 'Falta el nombre del fondo.';
  if (name.length > MAX_FUND_NAME_LENGTH) {
    return `El nombre del fondo debe tener como máximo ${MAX_FUND_NAME_LENGTH} caracteres.`;
  }
  // Inactive funds keep their name: they still show in the ledger.
  const taken = funds.find((fund) => fund.id !== selfId && sameName(fund.name, name));
  return taken ? `Ya existe un fondo con el nombre «${taken.name}».` : null;
}

export function planNewFund(
  funds: readonly Fund[],
  input: { name: string; restricted?: boolean; openingBalance?: string },
): NewFundResult {
  const name = cleanName(input.name);
  const error = nameError(funds, name);
  if (error) return reject(error);
  return { ok: true, fund: { name, kind: 'REGULAR', active: true, restricted: input.restricted ?? false }, openingBalance: null };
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
  /** What the fund holds: it is only deactivated with nothing. */
  balance: Cents,
): FundChangeResult {
  const fund = findFund(funds, fundId);
  if (!fund) return reject('El fondo no existe.');
  // What were recorded in it would not count as a tithe nor as an offering.
  if (active && fund.kind === 'RETIRED') {
    return reject(`El fondo ${fund.name} se retiró al juntar los diezmos y las ofrendas en el fondo General: no se puede activar.`);
  }
  // Every reconciliation moves 10 % of the tithes into it (story 12); every tithe and offering is recorded in the General.
  if (!active && fund.kind !== 'REGULAR') return reject(`El fondo ${fund.name} no se puede desactivar.`);
  return { ok: true, before: fund, after: { ...fund, active } };
}

export function planFundRestricted(funds: readonly Fund[], fundId: string, restricted: boolean): FundChangeResult {
  const fund = findFund(funds, fundId);
  if (!fund) return reject('El fondo no existe.');
  return { ok: true, before: fund, after: { ...fund, restricted } };
}

/** A catalog with entries is never deleted, only deactivated (story 18). */
export function planFundDeletion(
  funds: readonly Fund[],
  fundId: string,
  /** `destinationOf`: the line items that transfer to it. */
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
