/**
 * Whether the side menu is visible or hidden is kept on this device, in a
 * cookie, not in the account (spec #78). A cookie and not localStorage: the
 * server reads it and draws the menu as it was left, with no jump on load.
 */
export const SIDEBAR_COOKIE = 'sidebar_state';

/** One year: the device keeps the choice until the user changes it. */
export const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** The first time on a device there is no cookie, and the menu is visible. */
export function isSidebarOpen(saved: string | undefined): boolean {
  return saved !== 'false';
}
