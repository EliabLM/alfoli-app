import { FLAGS } from '@/domain/flag-registry';
import type { ChurchKeyOf, FlagRegistry, PublicKeyOf } from '@/domain/flags';
import type { Db } from './db';
import type { Tx } from './tenancy';
import { NotAllowedError } from './treasury/context';

export class FlagChangeError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'FlagChangeError';
  }
}

export class FlagOffError extends NotAllowedError {
  constructor(readonly flag: string) {
    super('Esta función todavía no está disponible para su iglesia.');
    this.name = 'FlagOffError';
  }
}

export type FlagChangeRequest = { key: string; enabled: boolean; churchId?: string; operator: string };

export type FlagListing = {
  key: string;
  description: string;
  scope: 'church' | 'public';
  general: boolean | null;
  church: boolean | null;
  enabled: boolean;
};

export function createFlags<const R extends FlagRegistry>(registry: R) {
  void registry;
  const notYet = (): never => {
    throw new Error('Not implemented');
  };
  return {
    registry,
    set: async (db: Db, request: FlagChangeRequest): Promise<{ changed: boolean }> => notYet() ?? (void db, void request, { changed: false }),
    list: async (db: Db, scope?: { churchId?: string }): Promise<FlagListing[]> => notYet() ?? (void db, void scope, []),
    isEnabled: async (tx: Tx, churchId: string, key: ChurchKeyOf<R>): Promise<boolean> => notYet() ?? (void tx, void churchId, void key, false),
    require: async (tx: Tx, churchId: string, key: ChurchKeyOf<R>): Promise<void> => notYet() ?? (void tx, void churchId, void key),
    enabledFor: async (db: Db, churchId: string): Promise<ReadonlySet<ChurchKeyOf<R>>> => notYet() ?? (void db, void churchId, new Set<ChurchKeyOf<R>>()),
    isPublicEnabled: async (db: Db, key: PublicKeyOf<R>): Promise<boolean> => notYet() ?? (void db, void key, false),
  };
}

export const flags = createFlags(FLAGS);
