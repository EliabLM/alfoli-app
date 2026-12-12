import type { DistributionLine, DistributionLineInput } from '@/domain/distribution';

export type DraftPart = DistributionLineInput['parts'][number] & { key: string };

export type DraftLine = Omit<DistributionLine, 'parts'> & {
  parts: DraftPart[];
};
