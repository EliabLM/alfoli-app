import type { NewChurchInput } from './church';
import type { LegalTextType } from './legal-texts';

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
  void input;
  return { ok: false, errors: [], fields: {} };
}
