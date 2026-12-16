'use client';

import { useState } from 'react';
import type { FormName } from '@/domain/save-report';
import { INITIAL_FORM_STATE, type FormState } from './form-state';
import { untilPageShown } from './page-arrival';
import { noteSave, sendReports } from './save-reports';
import { useWaiting } from './use-waiting';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
type Options = { form: FormName; untilPage?: boolean };

export function useFormAction(action: Action, { form: name, untilPage = false }: Options): [FormState, (form: FormData) => void, boolean] {
  const [state, setState] = useState(INITIAL_FORM_STATE);
  const [pending, run] = useWaiting();

  const submit = (form: FormData) =>
    run(async () => {
      const startedAt = Date.now();
      const answer = await action(state, form);
      const endedAt = Date.now();
      if (answer.offline) noteSave(name, startedAt, answer.expired ? 'expired' : 'failed', endedAt);
      else {
        const settled = untilPageShown().then((shown) => {
          if (!shown) noteSave(name, startedAt, 'unshown', endedAt);
          void sendReports();
        });
        if (untilPage) await settled;
      }
      setState(answer);
    });

  return [state, submit, pending];
}
