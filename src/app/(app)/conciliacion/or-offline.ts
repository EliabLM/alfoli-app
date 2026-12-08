import { unstable_rethrow } from 'next/navigation';
import type { FormState } from '../form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

/** An action that could not reach the server says so in the form, with what was typed still there. */
export const orOffline =
  (action: Action, message: string): Action =>
  async (state, form) => {
    try {
      return await action(state, form);
    } catch (error) {
      // A redirect (the session ended) is not a lost connection.
      unstable_rethrow(error);
      return { error: message, done: 0 };
    }
  };
