'use client';

import { useState } from 'react';
import { INITIAL_FORM_STATE, type FormState } from './form-state';
import { untilPageShown } from './page-arrival';
import { useWaiting } from './use-waiting';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export function useFormAction(action: Action, { untilPage = false }: { untilPage?: boolean } = {}): [FormState, (form: FormData) => void, boolean] {
  const [state, setState] = useState(INITIAL_FORM_STATE);
  const [pending, run] = useWaiting();
  const submit = (form: FormData) =>
    run(async () => {
      const answer = await action(state, form);
      if (untilPage) await untilPageShown();
      setState(answer);
    });
  return [state, submit, pending];
}
