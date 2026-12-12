import { createHash, randomUUID } from 'node:crypto';
import { repeatRejection, submissionContent } from '@/domain/submission';
import { EarlierSubmissionError, TreasuryError, type WriteContext } from './context';

export type Submitted = { submissionId?: string };

export type Claim = { entryId: string; repeated: boolean; sameContent: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function claimSubmission({ tx, churchId }: WriteContext, kind: string, { submissionId, ...input }: Submitted): Promise<Claim> {
  const entryId = randomUUID();
  const fresh = { entryId, repeated: false, sameContent: true };
  if (!submissionId) return fresh;
  if (!UUID.test(submissionId)) throw new TreasuryError(['El envío no es válido. Recargue la página e intente de nuevo.']);
  const key = { churchId, id: submissionId };
  const content = createHash('sha256').update(submissionContent(kind, input)).digest('hex');
  const { count } = await tx.submission.createMany({ data: [{ ...key, content, entryId }], skipDuplicates: true });
  if (count > 0) return fresh;
  const earlier = await tx.submission.findUniqueOrThrow({ where: { churchId_id: key } });
  return { entryId: earlier.entryId, repeated: true, sameContent: earlier.content === content };
}

export function savedBefore<T>(claim: Claim, saved: T | undefined): T {
  const rejection = repeatRejection(claim.sameContent, Boolean(saved));
  if (rejection) throw new EarlierSubmissionError(rejection, claim.entryId);
  return saved!;
}
