import type { ChurchDetailsInput } from '@/domain/church-details';
import { firstSteps, type FirstSteps } from '@/domain/first-steps';
import type { Db } from '../db';
import { flags } from '../flags';
import { asTreasurer, inChurchOf } from './context';

export type FirstStepsView = FirstSteps;

const text = (value: string | null) => value ?? '';

export function getFirstSteps(db: Db, userId: string): Promise<FirstStepsView | null> {
  return inChurchOf(db, userId, async ({ tx, churchId, role }) => {
    if (role !== 'TREASURER' || !(await flags.isEnabled(tx, churchId, 'first-steps'))) return null;
    const church = await tx.church.findUniqueOrThrow({
      where: { id: churchId },
      select: {
        firstStepsClosedAt: true,
        legendDownloadedAt: true,
        name: true,
        nit: true,
        city: true,
        address: true,
        phone: true,
        email: true,
        representative: true,
        contact: true,
      },
    });
    if (church.firstStepsClosedAt) return null;
    const [openings, fundOpenings, invitations] = await Promise.all([
      tx.entry.count({ where: { type: 'OPENING_BALANCE' } }),
      tx.fundEntry.count({ where: { type: 'OPENING_BALANCE' } }),
      tx.invitation.count({ where: { role: 'PASTOR' } }),
    ]);
    const details: ChurchDetailsInput = {
      name: church.name,
      nit: text(church.nit),
      city: text(church.city),
      address: text(church.address),
      phone: text(church.phone),
      email: text(church.email),
      representative: text(church.representative),
      contact: text(church.contact),
    };
    return firstSteps({
      hasOpeningBalance: openings + fundOpenings > 0,
      hasPastorInvitation: invitations > 0,
      details,
      legendDownloaded: church.legendDownloadedAt !== null,
    });
  });
}

export function closeFirstSteps(db: Db, userId: string): Promise<void> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    await flags.require(tx, churchId, 'first-steps');
    const { count } = await tx.church.updateMany({ where: { id: churchId, firstStepsClosedAt: null }, data: { firstStepsClosedAt: new Date() } });
    if (count === 0) return;
    await log({ action: 'church.firstStepsClosed', entity: 'Church', entityId: churchId });
  });
}
