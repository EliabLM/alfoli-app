import { unstable_rethrow } from 'next/navigation';
import type { FormState } from '../form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export const orOffline =
  (action: Action, message: string): Action =>
  async (state, form) => {
    try {
      return await action(state, form);
    } catch (error) {
      unstable_rethrow(error);
      return { error: message, done: 0 };
    }
  };
