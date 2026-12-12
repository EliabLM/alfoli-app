import { unstable_rethrow } from 'next/navigation';
import type { FormState } from './form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export const NOT_SAVED = 'No se guardó. Revise la conexión e intente de nuevo.';

export const NOT_DELETED = 'No se borró. Revise la conexión e intente de nuevo.';

export const UNSURE_IF_SAVED =
  'No sabemos si se guardó. Cuando vuelva la conexión, guárdelo otra vez sin cerrar este formulario: no quedará repetido. Si lo cerró o recargó la página, revise primero si ya aparece.';

export const CHECK_BEFORE_REPEATING = 'No sabemos si se guardó. Cuando vuelva la conexión, revise si ya aparece antes de repetirlo.';

export const orOffline =
  (action: Action, message = NOT_SAVED): Action =>
  async (state, form) => {
    try {
      return await action(state, form);
    } catch (error) {
      unstable_rethrow(error);
      return { error: message, done: 0, offline: true };
    }
  };
