import type { FormState } from './form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export function useSendOnce(send: Action, onEarlier?: () => void): Action {
  return send;
}
