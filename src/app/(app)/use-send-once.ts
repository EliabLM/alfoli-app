'use client';

import { useRef } from 'react';
import type { FormState } from './form-state';
import { orOffline, UNSURE_IF_SAVED } from './or-offline';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export function useSendOnce(send: Action, onEarlier?: () => void, keep?: Action): Action {
  const unanswered = useRef<string | null>(null);
  const ask = orOffline(send, UNSURE_IF_SAVED, UNSURE_IF_SAVED, (late) => {
    if (late.done) onEarlier?.();
  });
  return async (state, form) => {
    unanswered.current ??= crypto.randomUUID();
    form.set('submissionId', unanswered.current);
    const answer = await ask(state, form);
    if (answer.offline) {
      const kept = await keep?.(state, form);
      if (!kept?.unsent) return answer;
      unanswered.current = null;
      return kept;
    }
    unanswered.current = null;
    if (answer.earlier) onEarlier?.();
    return answer;
  };
}
