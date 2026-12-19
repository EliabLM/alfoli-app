import type { ChurchLegalData } from '@/domain/legal-texts';
import type { Db } from './db';

export async function findPublicChurch(db: Db, publicId: string): Promise<ChurchLegalData | null> {
  void db;
  void publicId;
  return null;
}

export async function readChurchPolicy(db: Db, publicId: string): Promise<ChurchLegalData | null> {
  return findPublicChurch(db, publicId);
}
