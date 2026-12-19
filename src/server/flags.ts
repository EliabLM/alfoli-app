import { randomUUID } from 'node:crypto';
import { FLAGS } from '@/domain/flag-registry';
import {
  planFlagChange,
  resolveFlag,
  type ChurchKeyOf,
  type FlagRegistry,
  type FlagScope,
  type PublicKeyOf,
} from '@/domain/flags';
import { writeAuditLog, writeSystemAuditLog } from './audit';
import type { Db } from './db';
import { enterChurch, type Tx } from './tenancy';
import { NotAllowedError } from './treasury/context';

export const SYSTEM_USER_ID = 'system';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUBLIC_OFF = 'Esta función todavía no está disponible.';
const NO_CHURCH = 'No hay una iglesia con ese id.';

export class FlagChangeError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'FlagChangeError';
  }
}

export class FlagOffError extends NotAllowedError {
  constructor(
    readonly flag: string,
    message = 'Esta función todavía no está disponible para su iglesia.',
  ) {
    super(message);
    this.name = 'FlagOffError';
  }
}

export type FlagChangeRequest = { key: string; enabled: boolean; churchId?: string; operator: string };

export type FlagListing = {
  key: string;
  description: string;
  scope: FlagScope;
  general: boolean | null;
  church: boolean | null;
  enabled: boolean;
};

async function requireChurch(tx: Tx, churchId: string): Promise<void> {
  if (!UUID.test(churchId)) throw new FlagChangeError([NO_CHURCH]);
  await enterChurch(tx, churchId);
  if (!(await tx.church.findUnique({ where: { id: churchId }, select: { id: true } }))) throw new FlagChangeError([NO_CHURCH]);
}

export async function ensureSystemUser(tx: Tx): Promise<void> {
  await tx.user.upsert({
    where: { id: SYSTEM_USER_ID },
    update: {},
    create: { id: SYSTEM_USER_ID, name: 'Sistema', email: 'sistema@alfoli.invalid' },
  });
}

export function createFlags<const R extends FlagRegistry>(registry: R) {
  const churchKeys = Object.keys(registry).filter((key) => registry[key].scope === 'church') as ChurchKeyOf<R>[];

  async function enabledIn(tx: Tx, churchId: string): Promise<ReadonlySet<ChurchKeyOf<R>>> {
    if (churchKeys.length === 0) return new Set();
    const general = await tx.featureFlag.findMany({ where: { key: { in: churchKeys } } });
    const church = await tx.churchFeatureFlag.findMany({ where: { churchId, key: { in: churchKeys } } });
    const generalOf = new Map(general.map((row) => [row.key, row.enabled]));
    const churchOf = new Map(church.map((row) => [row.key, row.enabled]));
    return new Set(
      churchKeys.filter((key) => resolveFlag(registry, key, { general: generalOf.get(key), church: churchOf.get(key) })),
    );
  }

  async function setGeneral(tx: Tx, change: { key: string; enabled: boolean; operator: string }): Promise<{ changed: boolean }> {
    const { key, enabled, operator } = change;
    const current = await tx.featureFlag.findUnique({ where: { key } });
    if (current?.enabled === enabled) return { changed: false };
    await tx.featureFlag.upsert({ where: { key }, update: { enabled, updatedAt: new Date() }, create: { key, enabled } });
    await writeSystemAuditLog(tx, {
      operator,
      action: enabled ? 'flag.enabled' : 'flag.disabled',
      entity: 'FeatureFlag',
      entityId: key,
      before: current ? { flag: key, enabled: current.enabled } : undefined,
      after: { flag: key, enabled },
    });
    return { changed: true };
  }

  async function setForChurch(
    tx: Tx,
    change: { key: string; enabled: boolean; churchId: string; operator: string },
  ): Promise<{ changed: boolean }> {
    const { key, enabled, churchId, operator } = change;
    await requireChurch(tx, churchId);
    const current = await tx.churchFeatureFlag.findUnique({ where: { churchId_key: { churchId, key } } });
    if (current?.enabled === enabled) return { changed: false };
    const row = await tx.churchFeatureFlag.upsert({
      where: { churchId_key: { churchId, key } },
      update: { enabled, updatedAt: new Date() },
      create: { id: randomUUID(), churchId, key, enabled },
    });
    const action = enabled ? 'flag.enabled' : 'flag.disabled';
    await ensureSystemUser(tx);
    await writeAuditLog(tx, {
      churchId,
      userId: SYSTEM_USER_ID,
      action,
      entity: 'ChurchFeatureFlag',
      entityId: row.id,
      before: current ? { flag: key, enabled: current.enabled } : undefined,
      after: { flag: key, enabled, operator },
    });
    await writeSystemAuditLog(tx, {
      operator,
      action,
      entity: 'ChurchFeatureFlag',
      entityId: key,
      before: current ? { flag: key, enabled: current.enabled, churchId } : undefined,
      after: { flag: key, enabled, churchId },
    });
    return { changed: true };
  }

  return {
    registry,

    async set(db: Db, request: FlagChangeRequest): Promise<{ changed: boolean }> {
      const planned = planFlagChange(registry, request);
      if (!planned.ok) throw new FlagChangeError(planned.errors);
      const { key, enabled, churchId, operator } = planned.change;
      return db.$transaction((tx) =>
        churchId ? setForChurch(tx, { key, enabled, churchId, operator }) : setGeneral(tx, { key, enabled, operator }),
      );
    },

    list(db: Db, scope: { churchId?: string } = {}): Promise<FlagListing[]> {
      return db.$transaction(async (tx) => {
        if (scope.churchId) await requireChurch(tx, scope.churchId);
        const general = new Map((await tx.featureFlag.findMany()).map((row) => [row.key, row.enabled]));
        const church = new Map(
          scope.churchId ? (await tx.churchFeatureFlag.findMany({ where: { churchId: scope.churchId } })).map((row) => [row.key, row.enabled]) : [],
        );
        return Object.entries(registry).map(([key, definition]) => {
          const values = { general: general.get(key) ?? null, church: definition.scope === 'church' ? (church.get(key) ?? null) : null };
          return { key, description: definition.description, scope: definition.scope, ...values, enabled: resolveFlag(registry, key, values) };
        });
      });
    },

    async isEnabled(tx: Tx, churchId: string, key: ChurchKeyOf<R>): Promise<boolean> {
      return (await enabledIn(tx, churchId)).has(key);
    },

    async require(tx: Tx, churchId: string, key: ChurchKeyOf<R>): Promise<void> {
      if (!(await enabledIn(tx, churchId)).has(key)) throw new FlagOffError(key);
    },

    enabledIn,

    enabledFor(db: Db, churchId: string): Promise<ReadonlySet<ChurchKeyOf<R>>> {
      if (churchKeys.length === 0) return Promise.resolve(new Set());
      return db.$transaction(async (tx) => {
        await enterChurch(tx, churchId);
        return enabledIn(tx, churchId);
      });
    },

    async requirePublic(db: Db, key: PublicKeyOf<R>): Promise<void> {
      const general = await db.featureFlag.findUnique({ where: { key } });
      if (!resolveFlag(registry, key, { general: general?.enabled })) throw new FlagOffError(key, PUBLIC_OFF);
    },

    async publicEnabledIn(tx: Tx, key: PublicKeyOf<R>): Promise<boolean> {
      const general = await tx.featureFlag.findUnique({ where: { key } });
      return resolveFlag(registry, key, { general: general?.enabled });
    },

    async isPublicEnabled(db: Db, key: PublicKeyOf<R>): Promise<boolean> {
      const general = await db.featureFlag.findUnique({ where: { key } });
      return resolveFlag(registry, key, { general: general?.enabled });
    },
  };
}

export const flags = createFlags(FLAGS);
