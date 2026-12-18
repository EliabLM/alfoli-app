import type { MinistryKind } from './catalog';
import { planChurchDetails, type ChurchDetails, type ChurchDetailsInput } from './church-details';
import type { FundKind } from './funds';
import type { LineItemKind, LineItemType } from './line-items';
import { planUserName } from './user-name';

export type ChurchContactInput = Omit<ChurchDetailsInput, 'name'>;

export type NewChurchInput = {
  churchName: string;
  details?: ChurchContactInput;
  treasurer: { name: string; email: string; password: string };
};

export type NewChurchPlan = {
  churchName: string;
  details?: ChurchDetails;
  treasurer: { name: string; email: string; password: string };
  funds: { name: string; kind: FundKind }[];
  ministries: { name: string; kind: MinistryKind }[];
  accounts: { name: string; kind: MoneyAccountKind }[];
  lineItems: InitialLineItem[];
};

export type InitialLineItem = { name: string; kind: LineItemKind; type: LineItemType };

export type MoneyAccountKind = 'REGULAR' | 'CASH';

export type PlanResult = { ok: true; plan: NewChurchPlan } | { ok: false; errors: string[] };

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

const INITIAL_FUNDS: { name: string; kind: FundKind }[] = [
  { name: 'General', kind: 'GENERAL' },
  { name: 'Diezmo de diezmos', kind: 'TITHE_OF_TITHES' },
];
const INITIAL_MINISTRIES: { name: string; kind: MinistryKind }[] = [
  { name: 'Administración', kind: 'ADMINISTRATION' },
];
const INITIAL_ACCOUNTS: { name: string; kind: MoneyAccountKind }[] = [
  { name: 'Efectivo', kind: 'CASH' },
  { name: 'Nequi del tesorero', kind: 'REGULAR' },
];
const INITIAL_LINE_ITEMS: InitialLineItem[] = [
  { name: 'Diezmo de diezmos', kind: 'TITHE_OF_TITHES', type: 'TRANSFER' },
  { name: 'Nómina', kind: 'PAYROLL', type: 'PAYMENT' },
  { name: 'Otros gastos', kind: 'OTHER_EXPENSES', type: 'PAYMENT' },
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
  const details = input.details && churchName ? planChurchDetails({ ...input.details, name: churchName }) : undefined;
  if (details && !details.ok) errors.push(...details.errors);
  if (!name.ok || errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    plan: {
      churchName,
      ...(details?.ok && { details: details.details }),
      treasurer: { name: name.name, email, password },
      funds: INITIAL_FUNDS.map((fund) => ({ ...fund })),
      ministries: INITIAL_MINISTRIES.map((ministry) => ({ ...ministry })),
      accounts: INITIAL_ACCOUNTS.map((account) => ({ ...account })),
      lineItems: INITIAL_LINE_ITEMS.map((lineItem) => ({ ...lineItem })),
    },
  };
}
