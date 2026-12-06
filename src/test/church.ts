import { randomUUID } from 'node:crypto';
import { createChurch } from '@/server/churches';
import type { Db } from '@/server/db';
import { appPool, asApp } from './db';

export type Church = { churchId: string; treasurerId: string; pastorId: string };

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
  return { churchId, treasurerId: userId, pastorId };
}

/** Audit entries of a church other than its onboarding, oldest first. */
export async function auditLog(churchId: string) {
  return asApp({ churchId }, async (client) =>
    (await client.query(
      `SELECT user_id AS "userId", action, entity, entity_id AS "entityId", before, after
       FROM audit_logs WHERE action <> 'church.created' ORDER BY created_at, id`,
    )).rows,
  );
}
