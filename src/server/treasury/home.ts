import type { Home } from '@/domain/home';
import type { Db } from '../db';

/** The home page (Inicio) of the user's church; `canWrite` says whether it offers the treasurer's buttons. */
export type HomePage = Home & { canWrite: boolean };

/** The home page of the user's church (spec 181). Treasurer and pastors read it. */
export function getHome(_db: Db, _userId: string, _now: Date = new Date()): Promise<HomePage> {
  throw new Error('Not implemented');
}
