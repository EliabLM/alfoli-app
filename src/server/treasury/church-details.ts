import { planChurchDetails, type ChurchDetailsInput, type ChurchStatus } from '@/domain/church-details';
import type { Db } from '../db';
import { flags } from '../flags';
import { asTreasurer, changedFields, inChurchOf, orThrow } from './context';

export type ChurchDetailsView = {
  status: ChurchStatus;
  activeSince: Date;
  withdrawnAt: Date | null;
  details: ChurchDetailsInput;
};

const FIELDS = {
  name: true,
  nit: true,
  city: true,
  address: true,
  phone: true,
  email: true,
  representative: true,
  contact: true,
} as const;

type Stored = { [Key in keyof ChurchDetailsInput]: Key extends 'name' ? string : string | null };

const asInput = (stored: Stored): ChurchDetailsInput => ({
  name: stored.name,
  nit: stored.nit ?? '',
  city: stored.city ?? '',
  address: stored.address ?? '',
  phone: stored.phone ?? '',
  email: stored.email ?? '',
  representative: stored.representative ?? '',
  contact: stored.contact ?? '',
});

export function getChurchDetails(db: Db, userId: string): Promise<ChurchDetailsView> {
  return inChurchOf(db, userId, async ({ tx, churchId }) => {
    await flags.require(tx, churchId, 'church-details');
    const church = await tx.church.findUniqueOrThrow({
      where: { id: churchId },
      select: { ...FIELDS, status: true, createdAt: true, activatedAt: true, withdrawnAt: true },
    });
    return {
      status: church.status,
      activeSince: church.activatedAt ?? church.createdAt,
      withdrawnAt: church.withdrawnAt,
      details: asInput(church),
    };
  });
}

export function updateChurchDetails(db: Db, userId: string, input: ChurchDetailsInput): Promise<ChurchDetailsInput> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    await flags.require(tx, churchId, 'church-details');
    const { details } = orThrow(planChurchDetails(input));
    const before = await tx.church.findUniqueOrThrow({ where: { id: churchId }, select: FIELDS });
    const { data, previous } = changedFields<Stored>(before, details);
    if (Object.keys(data).length === 0) return asInput(before);
    const after = await tx.church.update({ where: { id: churchId }, data, select: FIELDS });
    await log({ action: 'church.detailsChanged', entity: 'Church', entityId: churchId, before: previous, after: data });
    return asInput(after);
  });
}
