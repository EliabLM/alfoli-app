import { randomUUID } from 'node:crypto';
import { PRIVACY_NOTICE_VERSION } from '@/domain/privacy';
import { writeAuditLog } from './audit';
import type { Db } from './db';
import { enterChurch } from './tenancy';
import { requireActiveChurch } from './treasury';

export class PrivacyNoticeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PrivacyNoticeError';
  }
}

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

export function acceptPrivacyNotice(db: Db, input: { churchId: string; userId: string }): Promise<void> {
  const { churchId, userId } = input;
  return db.$transaction(async (tx) => {
    await enterChurch(tx, churchId);
    await requireActiveChurch(tx, churchId);
    const membership = await tx.membership.findFirst({ where: { churchId, userId }, select: { role: true } });
    if (membership?.role !== 'TREASURER') {
      throw new PrivacyNoticeError('Solo el tesorero de la iglesia puede aceptar el aviso de privacidad.');
    }
    const id = randomUUID();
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
