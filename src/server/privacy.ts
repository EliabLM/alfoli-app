import { randomUUID } from 'node:crypto';
import { PRIVACY_NOTICE_VERSION } from '@/domain/privacy';
import { writeAuditLog } from './audit';
import type { Db } from './db';
import { enterChurch } from './tenancy';

export class PrivacyNoticeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PrivacyNoticeError';
  }
}

/** The notice version this user last accepted in this church, or null. */
export function acceptedPrivacyVersion(db: Db, churchId: string, userId: string): Promise<string | null> {
  return db.$transaction(async (tx) => {
    await enterChurch(tx, churchId);
    const last = await tx.privacyAcceptance.findFirst({
      where: { userId },
      orderBy: { acceptedAt: 'desc' },
      select: { noticeVersion: true },
    });
    return last?.noticeVersion ?? null;
  });
}

/**
 * Records that the treasurer accepted the current notice (spec #1, story 6).
 * Only a treasurer of that church can. The audit log notes it in the same
 * transaction (#30); accepting twice keeps one record and one entry.
 */
export function acceptPrivacyNotice(db: Db, input: { churchId: string; userId: string }): Promise<void> {
  const { churchId, userId } = input;
  return db.$transaction(async (tx) => {
    await enterChurch(tx, churchId);
    const membership = await tx.membership.findFirst({ where: { churchId, userId }, select: { role: true } });
    if (membership?.role !== 'TREASURER') {
      throw new PrivacyNoticeError('Solo el tesorero de la iglesia puede aceptar el aviso de privacidad.');
    }
    const id = randomUUID();
    // ON CONFLICT DO NOTHING: `count` is 0 when this version was already accepted,
    // also by a request running at the same time.
    const { count } = await tx.privacyAcceptance.createMany({
      data: [{ id, churchId, userId, noticeVersion: PRIVACY_NOTICE_VERSION }],
      skipDuplicates: true,
    });
    if (count === 0) return;
    await writeAuditLog(tx, {
      churchId,
      userId,
      action: 'privacy.accepted',
      entity: 'PrivacyAcceptance',
      entityId: id,
      after: { noticeVersion: PRIVACY_NOTICE_VERSION },
    });
  });
}
