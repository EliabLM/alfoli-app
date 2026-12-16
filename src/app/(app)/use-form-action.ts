'use client';

import { useActionState } from 'react';
import { INITIAL_FORM_STATE, type FormState } from './form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export function useFormAction(action: Action): [FormState, (form: FormData) => void, boolean] {
  return useActionState(action, INITIAL_FORM_STATE);
}
