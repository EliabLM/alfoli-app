'use client';

import type { AlfoliContact } from '@/domain/legal-texts';
import type { FormState } from '../(app)/form-state';

export type RegisterFormProps = {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  alfoli: AlfoliContact;
};

export function RegisterForm(props: RegisterFormProps) {
  void props;
  return null;
}
