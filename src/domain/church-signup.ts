import { planNewChurch, type NewChurchInput } from './church';
import { LEGAL_TEXT_TYPES, legalTextTitle, type LegalTextType } from './legal-texts';

export type SignupField = 'email' | LegalTextType;

export type ChurchSignupInput = {
  church: { name: string; nit: string; city: string; address: string; phone: string; email: string; representative: string };
  treasurer: { name: string; email: string; password: string };
  accepted: LegalTextType[];
};

export type ChurchSignupPlan =
  | { ok: true; church: NewChurchInput; types: LegalTextType[]; representsChurch: boolean }
  | { ok: false; errors: string[]; fields: Partial<Record<SignupField, string>> };

export const UNCHECKED_MESSAGE = 'Marque esta casilla para terminar.';
export const EMAIL_TAKEN_MESSAGE = 'Ese correo ya tiene cuenta en Alfolí. Entre con él o use otro.';
export const TOO_MANY_ATTEMPTS_MESSAGE = 'Demasiados intentos desde esta conexión. Espere un rato y vuelva a intentar; lo escrito sigue aquí.';

export function planChurchSignup(input: ChurchSignupInput): ChurchSignupPlan {
  const church: NewChurchInput = {
    churchName: input.church.name,
    details: {
      nit: input.church.nit,
      city: input.church.city,
      address: input.church.address,
      phone: input.church.phone,
      email: input.church.email,
      representative: input.church.representative,
      contact: '',
    },
    treasurer: input.treasurer,
  };
  const planned = planNewChurch(church);
  const errors = planned.ok ? [] : [...planned.errors];

  const unchecked = LEGAL_TEXT_TYPES.filter((type) => !input.accepted.includes(type));
  const fields: Partial<Record<SignupField, string>> = {};
  for (const type of unchecked) fields[type] = UNCHECKED_MESSAGE;
  if (unchecked.length > 0) errors.push(`Falta marcar: ${unchecked.map(legalTextTitle).join('; ')}.`);

  if (errors.length > 0) return { ok: false, errors, fields };
  return { ok: true, church, types: [...LEGAL_TEXT_TYPES], representsChurch: true };
}

export function signupSummary(errors: string[], fields: Partial<Record<SignupField, string>>): string {
  void errors;
  void fields;
  return '';
}
