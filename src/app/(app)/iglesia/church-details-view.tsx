'use client';

import type { ChurchDetailsInput } from '@/domain/church-details';
import type { FormState } from '../form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export type ChurchDetailsViewProps = {
  details: ChurchDetailsInput;
  activeSince: string;
  canWrite: boolean;
  save: Action;
};

export function ChurchDetailsView(_props: ChurchDetailsViewProps) {
  return null;
}
