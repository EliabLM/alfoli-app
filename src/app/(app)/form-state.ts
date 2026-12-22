export type FormState = { error: string | null; done: number; warnings?: string[]; link?: string; savedId?: string; earlier?: boolean; offline?: boolean; expired?: boolean; unsent?: boolean; fields?: Record<string, string> };

export const INITIAL_FORM_STATE: FormState = { error: null, done: 0 };
