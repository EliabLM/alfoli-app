import type { Unsent } from '@/domain/unsent';
import type { Db } from '../db';

export type UnsentAnswer = { sent: true; entryId: string } | { sent: false; errors: string[] };

export async function receiveUnsent(db: Db, userId: string, item: Unsent): Promise<UnsentAnswer> {
  void db;
  void userId;
  void item;
  return { sent: false, errors: [] };
}
