import { TEST_CHURCH } from '../../e2e/fixtures';
import { FLAGS } from '@/domain/flag-registry';
import { planFlagChange } from '@/domain/flags';
import { createChurch, findChurchOfUser } from '@/server/churches';
import { createDb } from '@/server/db';
import { FlagChangeError, flags } from '@/server/flags';
import { acceptPrivacyNotice } from '@/server/privacy';
import { acceptInvitation, invitePastor } from '@/server/treasury';

export type SeededChurch = { churchId: string; treasurerId: string; pastorId: string | null };

export type SeedOptions = { withPastor?: boolean; church?: typeof TEST_CHURCH };

export async function seedTestChurch(appUrl: string, options: SeedOptions = {}): Promise<SeededChurch> {
  const { name, treasurer, pastor } = options.church ?? TEST_CHURCH;
  const db = createDb(appUrl);
  try {
    let treasurerId = (await db.user.findUnique({ where: { email: treasurer.email }, select: { id: true } }))?.id;
    let churchId: string;
    if (treasurerId) {
      churchId = (await findChurchOfUser(db, treasurerId))!.id;
    } else {
      ({ churchId, userId: treasurerId } = await createChurch(db, { churchName: name, treasurer }));
    }
    await acceptPrivacyNotice(db, { churchId, userId: treasurerId });

    let pastorId: string | null = null;
    if (options.withPastor) {
      pastorId = (await db.user.findUnique({ where: { email: pastor.email }, select: { id: true } }))?.id ?? null;
      if (!pastorId) {
        const invitation = await invitePastor(db, treasurerId, { email: pastor.email });
        ({ userId: pastorId } = await acceptInvitation(db, invitation.token, { name: pastor.name, password: pastor.password }));
      }
    }
    return { churchId, treasurerId, pastorId };
  } finally {
    await db.$disconnect();
  }
}

export async function enableChurchFlags(ownerUrl: string, churchId: string, keys: string[], operator: string): Promise<void> {
  const changes = keys.map((key) => {
    const isPublic = (FLAGS as Record<string, { scope: string }>)[key]?.scope === 'public';
    return { key, enabled: true, operator, ...(isPublic ? {} : { churchId }) };
  });
  const errors = changes.flatMap((change) => {
    const planned = planFlagChange(FLAGS, change);
    return planned.ok ? [] : planned.errors;
  });
  if (errors.length > 0) throw new FlagChangeError(errors);
  const db = createDb(ownerUrl);
  try {
    for (const change of changes) await flags.set(db, change);
  } finally {
    await db.$disconnect();
  }
}
