/**
 * What a form shows after submitting: null error means it went through.
 * `warnings` are notes for the treasurer about what was saved: they never block.
 * `link` is the path of an invitation, which the treasurer hands to the pastor.
 * `savedId` is what the operation saved, for the screen to point at it.
 */
export type FormState = { error: string | null; done: number; warnings?: string[]; link?: string; savedId?: string };

export const INITIAL_FORM_STATE: FormState = { error: null, done: 0 };
