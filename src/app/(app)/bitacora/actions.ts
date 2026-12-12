'use server';

import { localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { listAuditLog } from '@/server/treasury';
import { toAuditItem, type AuditBatch } from './items';

export async function loadAuditAction(cursor: string): Promise<AuditBatch> {
  const { user } = await requireAppAccess();
  const page = await listAuditLog(getDb(), user.id, { before: cursor });
  const today = localDate(new Date());
  return { items: page.rows.map((row) => toAuditItem(row, today)), nextCursor: page.nextCursor };
}
