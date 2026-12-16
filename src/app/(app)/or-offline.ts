import { unstable_rethrow } from 'next/navigation';
import { inTime, NoAnswerError } from './answer-limit';
import type { FormState } from './form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export const NOT_SAVED = 'No se guardó. Revise la conexión e intente de nuevo.';

export const NOT_DELETED = 'No se borró. Revise la conexión e intente de nuevo.';

export const NO_ANSWER =
  'El servidor no respondió a tiempo. El cambio pudo quedar guardado: compruébelo antes de intentarlo de nuevo.';

export const UNSURE_IF_SAVED =
  'No sabemos si se guardó. Cuando vuelva la conexión, guárdelo otra vez sin cerrar este formulario: no quedará repetido. Si lo cerró o recargó la página, revise primero si ya aparece.';

export const orOffline =
  (action: Action, message = NOT_SAVED, noAnswer = NO_ANSWER, onLate?: (answer: FormState) => void): Action =>
  async (state, form) => {
    try {
      return await inTime(async () => action(state, form), onLate);
    } catch (error) {
      if (error instanceof NoAnswerError) return { error: noAnswer, done: 0, offline: true, expired: true };
      unstable_rethrow(error);
      return { error: message, done: 0, offline: true };
    }
  };
