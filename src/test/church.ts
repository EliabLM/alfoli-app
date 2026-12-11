import { randomUUID } from 'node:crypto';
import { createChurch } from '@/server/churches';
import type { Db } from '@/server/db';
import { appPool, asApp } from './db';

/** `cashId` and `nequiId`: its accounts Efectivo and «Nequi del tesorero», which the onboarding makes. */
export type Church = { churchId: string; treasurerId: string; pastorId: string; cashId: string; nequiId: string };

/** A church made by the onboarding script, plus a pastor. */
export async function church(db: Db, name: string): Promise<Church> {
  const slug = name.toLowerCase().replace(/\W+/g, '-');
  const { churchId, userId } = await createChurch(db, {
    churchName: name,
    treasurer: { name: `Tesorero ${name}`, email: `tesorero-${slug}@ejemplo.test`, password: 'clave-segura-123' },
  });
  const pastorId = randomUUID();
  await appPool.query(
    `INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ($1, $2, $3, false, now(), now())`,
    [pastorId, `Pastor ${name}`, `pastor-${slug}@ejemplo.test`],
  );
  await asApp({ churchId }, (client) =>
    client.query(`INSERT INTO memberships (id, church_id, user_id, role) VALUES ($1, $2, $3, 'PASTOR')`, [
      randomUUID(),
      churchId,
      pastorId,
    ]),
  );
  const accounts = await asApp({ churchId }, async (client) => (await client.query(`SELECT id, kind::text FROM money_accounts`)).rows);
  const accountOf = (kind: string) => accounts.find((account) => account.kind === kind)!.id as string;
  return { churchId, treasurerId: userId, pastorId, cashId: accountOf('CASH'), nequiId: accountOf('REGULAR') };
}

/** Creates one more account in the church, as the catalog of accounts will (issue 160). */
export async function addAccount({ churchId }: Pick<Church, 'churchId'>, name: string, active = true): Promise<string> {
  const id = randomUUID();
  await asApp({ churchId }, (client) =>
    // After the ones there, as the catalog will: the clock of Prisma and the one of the database may differ.
    client.query(
      `INSERT INTO money_accounts (id, church_id, name, active, created_at)
       VALUES ($1, $2, $3, $4, (SELECT max(created_at) + interval '1 millisecond' FROM money_accounts WHERE church_id = $2))`,
      [id, churchId, name, active],
    ),
  );
  return id;
}

/** Audit entries of a church other than its onboarding, in the order they were written (`seq`: those of one transaction share `created_at`). */
export async function auditLog(churchId: string) {
  return asApp({ churchId }, async (client) =>
    (await client.query(
      `SELECT user_id AS "userId", action, entity, entity_id AS "entityId", before, after
       FROM audit_logs WHERE action <> 'church.created' ORDER BY seq`,
    )).rows,
  );
}
