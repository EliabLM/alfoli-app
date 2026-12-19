import { randomUUID } from 'node:crypto';
import {
  acceptanceKey,
  LEGAL_TEXT_VERSIONS,
  pendingLegalTexts,
  planLegalAcceptance,
  type AcceptedText,
  type ChurchLegalData,
  type LegalTextType,
} from '@/domain/legal-texts';
import { writeAuditLog } from './audit';
import type { Db } from './db';
import { flags } from './flags';
import { enterChurch, type Tx } from './tenancy';
import { inChurchOf, NotAllowedError, requireActiveChurch, TreasuryError } from './treasury/context';

export type AcceptedLegalText = AcceptedText & { acceptedAt: Date };

export type LegalTextsView = {
  churchId: string;
  role: 'TREASURER' | 'PASTOR';
  church: ChurchLegalData;
  accepted: AcceptedLegalText[];
  pending: LegalTextType[];
  publicId: string;
  publicPages: boolean;
};

export type LegalAcceptanceInput = { churchId: string; userId: string; types: LegalTextType[]; representsChurch: boolean };

async function loadAccepted(tx: Tx, userId: string): Promise<AcceptedLegalText[]> {
  const rows = await tx.privacyAcceptance.findMany({
    where: { userId, textType: { not: null } },
    orderBy: { acceptedAt: 'desc' },
    select: { textType: true, textVersion: true, acceptedAt: true },
  });
  return rows.map((row) => ({ type: row.textType, version: row.textVersion, acceptedAt: row.acceptedAt }));
}

export function acceptedLegalTexts(db: Db, churchId: string, userId: string): Promise<AcceptedLegalText[]> {
  return db.$transaction(async (tx) => {
    await enterChurch(tx, churchId);
    return loadAccepted(tx, userId);
  });
}

export async function recordLegalAcceptance(tx: Tx, input: LegalAcceptanceInput): Promise<void> {
  const { churchId, userId, types, representsChurch } = input;
  for (const type of types) {
    const version = LEGAL_TEXT_VERSIONS[type];
    const id = randomUUID();
    const declared = type === 'TERMS' && representsChurch;
    const { count } = await tx.privacyAcceptance.createMany({
      data: [{ id, churchId, userId, noticeVersion: acceptanceKey(type, version), textType: type, textVersion: version, representsChurch: declared }],
      skipDuplicates: true,
    });
    if (count === 0) continue;
    await writeAuditLog(tx, {
      churchId,
      userId,
      action: 'legal.accepted',
      entity: 'PrivacyAcceptance',
      entityId: id,
      after: { textType: type, textVersion: version, representsChurch: declared },
    });
  }
}

export function acceptLegalTexts(db: Db, input: { churchId: string; userId: string; marked: LegalTextType[] }): Promise<void> {
  const { churchId, userId, marked } = input;
  return db.$transaction(async (tx) => {
    await enterChurch(tx, churchId);
    await requireActiveChurch(tx, churchId);
    await flags.require(tx, churchId, 'legal-texts');
    const membership = await tx.membership.findFirst({ where: { churchId, userId }, select: { role: true } });
    if (membership?.role !== 'TREASURER') throw new NotAllowedError('Solo el tesorero de la iglesia puede aceptar los textos legales.');
    const { name } = await tx.church.findUniqueOrThrow({ where: { id: churchId }, select: { name: true } });
    const pending = pendingLegalTexts('TREASURER', await loadAccepted(tx, userId));
    const plan = planLegalAcceptance({ pending, marked, churchName: name });
    if (!plan.ok) throw new TreasuryError(plan.errors);
    await recordLegalAcceptance(tx, { churchId, userId, types: plan.types, representsChurch: plan.representsChurch });
  });
}

export function readLegalTexts(db: Db, userId: string): Promise<LegalTextsView> {
  return inChurchOf(db, userId, async ({ tx, churchId, role }) => {
    await flags.require(tx, churchId, 'legal-texts');
    const church = await tx.church.findUniqueOrThrow({
      where: { id: churchId },
      select: { name: true, nit: true, city: true, address: true, phone: true, email: true, representative: true, contact: true, publicId: true },
    });
    const { publicId, ...data } = church;
    const accepted = await loadAccepted(tx, userId);
    const publicPages = await flags.publicEnabledIn(tx, 'public-legal-pages');
    return { churchId, role, church: data, accepted, pending: pendingLegalTexts(role, accepted), publicId, publicPages };
  });
}
