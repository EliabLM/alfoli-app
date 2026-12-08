/**
 * The rule of the name of a user (spec #79, stories 14 to 19), the same
 * wherever a name is written. Pure: no database or framework.
 */

export type UserNameResult = { ok: true; name: string };

/**
 * Tidies what was typed. Only space separators count as spaces: tabs, line
 * breaks and the zero width space stay, so that the rule can reject them
 * (`trim` and `\s` would silently drop some).
 */
function normalizeUserName(typed: string): string {
  return typed
    .normalize('NFC')
    .replace(/’/g, "'")
    .replace(/\p{Zs}+/gu, ' ')
    .replace(/^ | $/g, '');
}

export function planUserName(typed: string): UserNameResult {
  return { ok: true, name: normalizeUserName(typed) };
}
