import { WITHDRAWN_MESSAGE } from '@/domain/church-details';
import { writeAuditLog, writeSystemAuditLog } from './audit';
import type { Db } from './db';
import { ensureSystemUser, SYSTEM_USER_ID } from './flags';
import { enterChurch } from './tenancy';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_CHURCH = 'No hay una iglesia con ese id.';

export class ChurchActivationError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'ChurchActivationError';
  }
}

export type PendingChurch = { id: string; name: string; city: string | null; representative: string | null; registeredAt: Date };

export async function listPendingChurches(owner: Db): Promise<PendingChurch[]> {
  const rows = await owner.church.findMany({
    where: { status: 'PENDING' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, city: true, representative: true, createdAt: true },
  });
  return rows.map(({ createdAt, ...church }) => ({ ...church, registeredAt: createdAt }));
}

export async function activateChurch(owner: Db, request: { churchId: string; operator: string }): Promise<{ changed: boolean }> {
  const { churchId } = request;
  const operator = request.operator.trim();
  if (!operator) throw new ChurchActivationError(['Falta decir quién activa la iglesia.']);
  if (!UUID.test(churchId)) throw new ChurchActivationError([NO_CHURCH]);

  return owner.$transaction(async (tx) => {
    await enterChurch(tx, churchId);
    const church = await tx.church.findUnique({ where: { id: churchId }, select: { status: true } });
    if (!church) throw new ChurchActivationError([NO_CHURCH]);
    if (church.status === 'WITHDRAWN') throw new ChurchActivationError([WITHDRAWN_MESSAGE]);
    if (church.status === 'ACTIVE') return { changed: false };

    await tx.church.update({ where: { id: churchId }, data: { status: 'ACTIVE', activatedAt: new Date() } });
    await ensureSystemUser(tx);
    await writeAuditLog(tx, {
      churchId,
      userId: SYSTEM_USER_ID,
      action: 'church.activated',
      entity: 'Church',
      entityId: churchId,
      before: { status: 'PENDING' },
      after: { status: 'ACTIVE', operator },
    });
    await writeSystemAuditLog(tx, {
      operator,
      action: 'church.activated',
      entity: 'Church',
      entityId: churchId,
      before: { status: 'PENDING' },
      after: { status: 'ACTIVE', churchId },
    });
    return { changed: true };
  });
}
