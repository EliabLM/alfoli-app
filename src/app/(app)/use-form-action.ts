'use client';

import { useState } from 'react';
import { INITIAL_FORM_STATE, type FormState } from './form-state';
import { useWaiting } from './use-waiting';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export function useFormAction(action: Action): [FormState, (form: FormData) => void, boolean] {
  const [state, setState] = useState(INITIAL_FORM_STATE);
  const [pending, run] = useWaiting();
  const submit = (form: FormData) => run(async () => setState(await action(state, form)));
  return [state, submit, pending];
}
