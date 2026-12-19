import type { ChurchLegalData } from '@/domain/legal-texts';
import { isPublicChurchId } from '@/domain/public-pages';
import type { Db } from './db';
import { flags } from './flags';

export async function findPublicChurch(db: Db, publicId: string): Promise<ChurchLegalData | null> {
  if (!isPublicChurchId(publicId)) return null;
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.public_id', ${publicId}, true)`;
    return tx.church.findFirst({
      where: { publicId },
      select: { name: true, nit: true, city: true, address: true, phone: true, email: true, representative: true, contact: true },
    });
  });
}

export async function readChurchPolicy(db: Db, publicId: string): Promise<ChurchLegalData | null> {
  await flags.requirePublic(db, 'public-legal-pages');
  return findPublicChurch(db, publicId);
}
