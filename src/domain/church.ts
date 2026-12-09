import type { MinistryKind } from './catalog';
import type { FundKind } from './funds';
import { planUserName } from './user-name';

/**
 * Rules for registering a church (the onboarding script). Pure: no database
 * or framework, so it is tested without a database.
 */

export type NewChurchInput = {
  churchName: string;
  treasurer: { name: string; email: string; password: string };
};

export type NewChurchPlan = {
  churchName: string;
  treasurer: { name: string; email: string; password: string };
  funds: { name: string; kind: FundKind }[];
  ministries: { name: string; kind: MinistryKind }[];
  accounts: { name: string; kind: MoneyAccountKind }[];
};

/** CASH marks the account Efectivo (spec #155). */
export type MoneyAccountKind = 'REGULAR' | 'CASH';

export type PlanResult = { ok: true; plan: NewChurchPlan } | { ok: false; errors: string[] };

/** Same limits Better Auth enforces on sign in (src/server/auth.ts). */
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

/** Catalogs every church starts with (spec #1, stories 12 and 13). */
const INITIAL_FUNDS: { name: string; kind: FundKind }[] = [
  { name: 'Diezmos', kind: 'TITHES' },
  { name: 'Ofrendas', kind: 'OFFERINGS' },
  { name: 'Diezmo de diezmos', kind: 'TITHE_OF_TITHES' },
];
const INITIAL_MINISTRIES: { name: string; kind: MinistryKind }[] = [
  { name: 'Administración', kind: 'ADMINISTRATION' },
  { name: 'Alabanzas', kind: 'PRAISE' },
];
/** Efectivo, and the account where the transfers arrived before there were accounts (spec #155). */
const INITIAL_ACCOUNTS: { name: string; kind: MoneyAccountKind }[] = [
  { name: 'Efectivo', kind: 'CASH' },
  { name: 'Nequi del tesorero', kind: 'REGULAR' },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function planNewChurch(input: NewChurchInput): PlanResult {
  const churchName = input.churchName.trim();
  const name = planUserName(input.treasurer.name);
  const email = input.treasurer.email.trim().toLowerCase();
  const { password } = input.treasurer;

  const errors: string[] = [];
  if (!churchName) errors.push('Falta el nombre de la iglesia.');
  if (!name.ok) errors.push(...name.errors);
  if (!EMAIL_PATTERN.test(email)) errors.push('El correo del tesorero no es válido.');
  if (password.length < MIN_PASSWORD_LENGTH) {
    errors.push(`La clave debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    errors.push(`La clave debe tener como máximo ${MAX_PASSWORD_LENGTH} caracteres.`);
  }
  if (!name.ok || errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    plan: {
      churchName,
      treasurer: { name: name.name, email, password },
      funds: INITIAL_FUNDS.map((fund) => ({ ...fund })),
      ministries: INITIAL_MINISTRIES.map((ministry) => ({ ...ministry })),
      accounts: INITIAL_ACCOUNTS.map((account) => ({ ...account })),
    },
  };
}
