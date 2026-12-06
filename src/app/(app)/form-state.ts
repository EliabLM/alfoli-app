/** What a form shows after submitting: null error means it went through. */
export type FormState = { error: string | null; done: number };

export const INITIAL_FORM_STATE: FormState = { error: null, done: 0 };
