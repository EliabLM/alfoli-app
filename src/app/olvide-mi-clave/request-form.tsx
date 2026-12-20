'use client';

import type { FormState } from '../(app)/form-state';

export type RequestFormProps = { action: (state: FormState, form: FormData) => Promise<FormState> };

export function RequestForm(props: RequestFormProps) {
  void props;
  return null;
}
