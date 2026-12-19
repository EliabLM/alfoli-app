import { withdrawalNotice } from '@/domain/church-withdrawal';
import { findChurchOfUser } from './churches';
import type { Db } from './db';
import { flags } from './flags';

export async function withdrawalNoticeOf(db: Db, userId: string): Promise<string | null> {
  const church = await findChurchOfUser(db, userId);
  if (church?.status !== 'WITHDRAWN' || !church.withdrawnAt) return null;
  if (!(await flags.enabledFor(db, church.id)).has('church-withdrawal')) return null;
  return withdrawalNotice(church.name, church.withdrawnAt);
}
