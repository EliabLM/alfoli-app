import type { Rejection } from './funds';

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

export const IN_REVIEW_MESSAGE = '';
export const WITHDRAWN_MESSAGE = '';

export function planChurchDetails(_input: ChurchDetailsInput): ChurchDetailsResult {
  return { ok: false, errors: [] };
}

export function writeRejection(_status: ChurchStatus): string | null {
  return null;
}

export function lacksContact(_details: Pick<ChurchDetails, 'contact'>): boolean {
  return false;
}
