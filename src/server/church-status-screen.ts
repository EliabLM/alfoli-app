import type { AcceptedTextLine, LegalBlock } from '@/domain/legal-texts';
import type { Db } from './db';

export type AcceptedTextWithBlocks = AcceptedTextLine & { blocks: LegalBlock[] | null };

export type StatusScreenExtras = {
  acceptedTexts: AcceptedTextWithBlocks[] | null;
  alfoliEmail: string | null;
  excelDelivered: boolean;
};

type Env = Record<string, string | undefined>;

export async function statusScreenExtras(db: Db, userId: string, env: Env = process.env): Promise<StatusScreenExtras> {
  void db;
  void userId;
  void env;
  return { acceptedTexts: null, alfoliEmail: null, excelDelivered: false };
}
