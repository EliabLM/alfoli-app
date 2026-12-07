/**
 * What a form shows after submitting: null error means it went through.
 * `warnings` are notes for the treasurer about what was saved: they never block.
 * `link` is the path of an invitation, which the treasurer hands to the pastor.
 */
export type FormState = { error: string | null; done: number; warnings?: string[]; link?: string };

export const INITIAL_FORM_STATE: FormState = { error: null, done: 0 };
