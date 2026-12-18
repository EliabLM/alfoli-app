import type { LegalBlock, LegalRole, LegalTextCard, LegalTextType, Segment } from '@/domain/legal-texts';

export type LegalCardView = LegalTextCard & {
  accepted: boolean;
  isNew: boolean;
  acceptedOn: string | null;
  label: Segment[];
  blocks: LegalBlock[];
};

export type LegalTextsMode = 'accept' | 'understood' | 'read';

export type LegalTextsFormProps = {
  mode: LegalTextsMode;
  role: LegalRole;
  churchName: string;
  cards: LegalCardView[];
  missingData: string[];
  accept: (marked: LegalTextType[]) => Promise<string | null>;
  understood: () => Promise<void>;
};

export function LegalTextsForm(_props: LegalTextsFormProps) {
  return null;
}
