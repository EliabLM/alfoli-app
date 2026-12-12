export const SIDEBAR_COOKIE = 'sidebar_state';

export const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function isSidebarOpen(saved: string | undefined): boolean {
  return saved !== 'false';
}
