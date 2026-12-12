import { auditFiltersToQuery, readAuditFilters } from '@/domain/audit-filters';
import { localDate } from '@/domain/time';
import { getDb } from '@/server/db';
import { listAuditLog } from '@/server/treasury';
import type { PagesRequest } from '../use-pages';
import { toAuditItem, type AuditBook } from './items';

export async function loadAudit(userId: string, { query, after, size }: PagesRequest): Promise<AuditBook> {
  const asked = readAuditFilters(new URLSearchParams(query));
  const { rows, total, nextCursor, revision, filters, people } = await listAuditLog(getDb(), userId, { filters: asked, after, size });
  const today = localDate(new Date());
  return {
    page: { rows: rows.map((row) => toAuditItem(row, today)), total, nextCursor },
    query: auditFiltersToQuery(asked),
    revision,
    filters,
    people,
  };
}
