'use client';

import { useRef } from 'react';
import type { FormState } from './form-state';
import { orOffline, UNSURE_IF_SAVED } from './or-offline';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export function useSendOnce(send: Action, onEarlier?: () => void): Action {
  const unanswered = useRef<string | null>(null);
  return orOffline(async (state, form) => {
    unanswered.current ??= crypto.randomUUID();
    form.set('submissionId', unanswered.current);
    const answer = await send(state, form);
    unanswered.current = null;
    if (answer.earlier) onEarlier?.();
    return answer;
  }, UNSURE_IF_SAVED);
}
