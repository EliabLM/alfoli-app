'use client';

import type { FirstSteps } from '@/domain/first-steps';
import type { FormState } from '../form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export type FirstStepsCardProps = { view: FirstSteps | null; enabled: ReadonlySet<string>; close: Action };

export function FirstStepsCard(_props: FirstStepsCardProps) {
  return null;
}
