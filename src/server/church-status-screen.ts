import { acceptedTextLines, renderLegalText, type AcceptedTextLine, type ChurchLegalData, type LegalBlock } from '@/domain/legal-texts';
import { findChurchOfUser } from './churches';
import type { Db } from './db';
import { flags } from './flags';
import { readAlfoliContact } from './legal-contact';
import { inChurchOf } from './treasury/context';

export type AcceptedTextWithBlocks = AcceptedTextLine & { blocks: LegalBlock[] | null };

export type StatusScreenExtras = {
  acceptedTexts: AcceptedTextWithBlocks[] | null;
  alfoliEmail: string | null;
  excelDelivered: boolean;
};

type Env = Record<string, string | undefined>;

const NOTHING: StatusScreenExtras = { acceptedTexts: null, alfoliEmail: null, excelDelivered: false };

async function acceptedTextsOf(db: Db, userId: string, env: Env): Promise<AcceptedTextWithBlocks[] | null> {
  const { contact } = readAlfoliContact(env);
  return inChurchOf(db, userId, async ({ tx, role }) => {
    if (role !== 'TREASURER') return null;
    const church: ChurchLegalData = await tx.church.findFirstOrThrow({
      select: { name: true, nit: true, city: true, address: true, phone: true, email: true, representative: true, contact: true },
    });
    const rows = await tx.privacyAcceptance.findMany({
      where: { userId, textType: { not: null } },
      select: { textType: true, textVersion: true, acceptedAt: true },
    });
    const accepted = rows.map((row) => ({ type: row.textType, version: row.textVersion, acceptedAt: row.acceptedAt }));
    return acceptedTextLines(accepted, church.name).map((line) => ({
      ...line,
      blocks: line.readable ? renderLegalText(line.type, { church, alfoli: contact }) : null,
    }));
  });
}

export async function statusScreenExtras(db: Db, userId: string, env: Env = process.env): Promise<StatusScreenExtras> {
  const church = await findChurchOfUser(db, userId);
  if (!church || church.status === 'ACTIVE') return NOTHING;
  const enabled = await flags.enabledFor(db, church.id);
  if (church.status === 'PENDING') {
    if (!enabled.has('legal-texts')) return NOTHING;
    return { ...NOTHING, acceptedTexts: await acceptedTextsOf(db, userId, env) };
  }
  if (!enabled.has('church-withdrawal')) return NOTHING;
  return { ...NOTHING, alfoliEmail: readAlfoliContact(env).contact.email, excelDelivered: true };
}
