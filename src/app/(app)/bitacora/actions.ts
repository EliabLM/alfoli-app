'use server';

import { localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { listAuditLog } from '@/server/treasury';
import { toAuditItem, type AuditBatch } from './items';

/**
 * The next, older page of the log. A read, not a write, but a server action is
 * not covered by the (app) layout: it checks the session and the privacy notice itself.
 */
export async function loadAuditAction(cursor: string): Promise<AuditBatch> {
  const { user } = await requireAppAccess();
  const page = await listAuditLog(getDb(), user.id, { before: cursor });
  const today = localDate(new Date());
  return { items: page.rows.map((row) => toAuditItem(row, today)), nextCursor: page.nextCursor };
}
