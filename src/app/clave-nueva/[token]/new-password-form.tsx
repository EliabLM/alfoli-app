'use client';

import type { FormState } from '../../(app)/form-state';

export type NewPasswordFormProps = { token: string; action: (state: FormState, form: FormData) => Promise<FormState> };

export function NewPasswordForm(props: NewPasswordFormProps) {
  void props;
  return null;
}
