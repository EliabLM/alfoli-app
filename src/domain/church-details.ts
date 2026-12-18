import type { Rejection } from './funds';
import { localDate } from './time';

export type ChurchStatus = 'PENDING' | 'ACTIVE' | 'WITHDRAWN';

export type ChurchDetailsInput = {
  name: string;
  nit: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  representative: string;
  contact: string;
};

export type ChurchDetails = Omit<ChurchDetailsInput, 'nit' | 'contact'> & { nit: string | null; contact: string | null };

export type ChurchDetailsResult = { ok: true; details: ChurchDetails } | Rejection;

export const IN_REVIEW_MESSAGE = 'Su iglesia está en revisión: todavía no puede registrar nada.';
export const WITHDRAWN_MESSAGE = 'Esta iglesia ya no usa Alfolí.';

export const MAX_DETAIL_LENGTH = 200;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const clean = (value: string) => value.trim().replace(/\s+/g, ' ');

const REQUIRED = [
  ['name', 'Escriba el nombre de la iglesia.', 'El nombre'],
  ['city', 'Escriba la ciudad de la iglesia.', 'La ciudad'],
  ['address', 'Escriba la dirección de la iglesia.', 'La dirección'],
  ['phone', 'Escriba el teléfono de la iglesia.', 'El teléfono'],
  ['email', 'Escriba el correo de la iglesia.', 'El correo'],
  ['representative', 'Escriba el representante legal o pastor responsable.', 'El representante'],
] as const;

const OPTIONAL = [
  ['nit', 'El NIT'],
  ['contact', 'El contacto para consultas'],
] as const;

export function planChurchDetails(input: ChurchDetailsInput): ChurchDetailsResult {
  const errors: string[] = [];
  const values = Object.fromEntries(Object.entries(input).map(([key, value]) => [key, clean(String(value))])) as ChurchDetailsInput;

  for (const [field, missing, subject] of REQUIRED) {
    if (!values[field]) errors.push(missing);
    else if ([...values[field]].length > MAX_DETAIL_LENGTH) errors.push(`${subject} puede tener hasta ${MAX_DETAIL_LENGTH} caracteres.`);
  }
  for (const [field, subject] of OPTIONAL) {
    if ([...values[field]].length > MAX_DETAIL_LENGTH) errors.push(`${subject} puede tener hasta ${MAX_DETAIL_LENGTH} caracteres.`);
  }
  if (values.email && !EMAIL_PATTERN.test(values.email)) errors.push('Escriba un correo completo, como iglesia@ejemplo.com.');
  if (errors.length > 0) return { ok: false, errors };

  return { ok: true, details: { ...values, nit: values.nit || null, contact: values.contact || null } };
}

export function writeRejection(status: ChurchStatus): string | null {
  if (status === 'PENDING') return IN_REVIEW_MESSAGE;
  if (status === 'WITHDRAWN') return WITHDRAWN_MESSAGE;
  return null;
}

export function lacksContact(details: Pick<ChurchDetails, 'contact'>): boolean {
  return !details.contact;
}

export const PURGE_AFTER_DAYS = 30;

export function purgeDate(withdrawnAt: Date): string {
  const [year, month, day] = localDate(withdrawnAt).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + PURGE_AFTER_DAYS)).toISOString().slice(0, 10);
}
