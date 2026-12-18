import type { AlfoliContact } from '@/domain/legal-texts';

export const LEGAL_CONTACT_VARIABLES = {
  address: 'ALFOLI_LEGAL_ADDRESS',
  city: 'ALFOLI_LEGAL_CITY',
  phone: 'ALFOLI_LEGAL_PHONE',
  email: 'ALFOLI_LEGAL_EMAIL',
} as const satisfies Record<keyof AlfoliContact, string>;

export function readAlfoliContact(_env: Record<string, string | undefined>): { contact: AlfoliContact; missing: string[] } {
  return { contact: { address: null, city: null, phone: null, email: null }, missing: [] };
}

export function alfoliContact(_env: Record<string, string | undefined> = process.env): AlfoliContact {
  return { address: null, city: null, phone: null, email: null };
}
