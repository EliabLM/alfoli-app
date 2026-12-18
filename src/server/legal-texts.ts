import type { AcceptedText, ChurchLegalData, LegalTextType } from '@/domain/legal-texts';
import type { Db } from './db';
import type { Tx } from './tenancy';

export type AcceptedLegalText = AcceptedText & { acceptedAt: Date };

export type LegalTextsView = {
  churchId: string;
  role: 'TREASURER' | 'PASTOR';
  church: ChurchLegalData;
  accepted: AcceptedLegalText[];
  pending: LegalTextType[];
};

export type LegalAcceptanceInput = { churchId: string; userId: string; types: LegalTextType[]; representsChurch: boolean };

export async function acceptedLegalTexts(_db: Db, _churchId: string, _userId: string): Promise<AcceptedLegalText[]> {
  return [];
}

export async function recordLegalAcceptance(_tx: Tx, _input: LegalAcceptanceInput): Promise<void> {}

export async function acceptLegalTexts(_db: Db, _input: { churchId: string; userId: string; marked: LegalTextType[] }): Promise<void> {}

export async function readLegalTexts(_db: Db, _userId: string): Promise<LegalTextsView> {
  return { churchId: '', role: 'PASTOR', church: { name: '', nit: null, city: null, address: null, phone: null, email: null, representative: null, contact: null }, accepted: [], pending: [] };
}
