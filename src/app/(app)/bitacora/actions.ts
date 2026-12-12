'use server';

import { requireAppAccess } from '@/server/current';
import type { PagesRequest } from '../use-pages';
import type { AuditBook } from './items';
import { loadAudit } from './load-audit';

export async function loadAuditAction(request: PagesRequest): Promise<AuditBook> {
  const { user } = await requireAppAccess();
  return loadAudit(user.id, request);
}
