/**
 * What a form shows after submitting: null error means it went through.
 * `warnings` are notes for the treasurer about what was saved: they never block.
 */
export type FormState = { error: string | null; done: number; warnings?: string[] };

export const INITIAL_FORM_STATE: FormState = { error: null, done: 0 };
