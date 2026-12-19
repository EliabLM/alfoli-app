import type { AlfoliContact } from '@/domain/legal-texts';

export const LEGAL_CONTACT_VARIABLES = {
  address: 'ALFOLI_LEGAL_ADDRESS',
  city: 'ALFOLI_LEGAL_CITY',
  phone: 'ALFOLI_LEGAL_PHONE',
  email: 'ALFOLI_LEGAL_EMAIL',
} as const satisfies Record<keyof AlfoliContact, string>;

type Env = Record<string, string | undefined>;

export function readAlfoliContact(env: Env): { contact: AlfoliContact; missing: string[] } {
  const contact: AlfoliContact = { address: null, city: null, phone: null, email: null };
  const missing: string[] = [];
  for (const field of Object.keys(LEGAL_CONTACT_VARIABLES) as (keyof AlfoliContact)[]) {
    const name = LEGAL_CONTACT_VARIABLES[field];
    const value = env[name]?.trim();
    if (value) contact[field] = value;
    else missing.push(name);
  }
  return { contact, missing };
}

const warned = new Set<string>();

export function alfoliContact(env: Env = process.env): AlfoliContact {
  const { contact, missing } = readAlfoliContact(env);
  const key = missing.join(',');
  if (missing.length > 0 && !warned.has(key)) {
    warned.add(key);
    console.warn(JSON.stringify({ event: 'legal_contact_missing', missing }));
  }
  return contact;
}
