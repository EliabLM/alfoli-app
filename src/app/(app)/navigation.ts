/**
 * Sections of the app by role. The bottom bar (phone) and the side menu
 * (desktop) both read this list, so a new screen is added in one place.
 * Inicio goes first for everyone (spec 181). The pastor only reads: its bar
 * is Inicio · Libro · Actas · Más and none of these sections offers it a way to write.
 */
export type NavIcon = 'home' | 'ledger' | 'reconcile' | 'minutes' | 'members' | 'funds' | 'accounts' | 'ministries' | 'line-items' | 'team' | 'audit';
export type NavItem = { href: string; label: string; icon: NavIcon };
export type Role = 'TREASURER' | 'PASTOR';

/** The role as the user reads it, in the side menu and in Más. */
export const ROLE_LABEL: Record<Role, string> = { TREASURER: 'Tesorero', PASTOR: 'Pastor' };

export const MORE_HREF = '/mas';

/** Not a section: it is opened from the foot of the side menu and from Más, for every user. */
export const PROFILE_HREF = '/perfil';

const HOME: NavItem = { href: '/', label: 'Inicio', icon: 'home' };
const LEDGER: NavItem = { href: '/libro', label: 'Libro', icon: 'ledger' };

const MEMBERS: NavItem = { href: '/miembros', label: 'Miembros', icon: 'members' };
const FUNDS: NavItem = { href: '/fondos', label: 'Fondos', icon: 'funds' };
const ACCOUNTS: NavItem = { href: '/cuentas', label: 'Cuentas', icon: 'accounts' };
const MINISTRIES: NavItem = { href: '/ministerios', label: 'Ministerios', icon: 'ministries' };
const LINE_ITEMS: NavItem = { href: '/rubros', label: 'Rubros', icon: 'line-items' };
const TEAM: NavItem = { href: '/equipo', label: 'Equipo', icon: 'team' };
const AUDIT: NavItem = { href: '/bitacora', label: 'Bitácora', icon: 'audit' };

const TREASURER = {
  tabs: [HOME, LEDGER, { href: '/conciliacion', label: 'Conciliar', icon: 'reconcile' }, MEMBERS],
  more: [FUNDS, ACCOUNTS, MINISTRIES, LINE_ITEMS, TEAM, AUDIT],
} satisfies { tabs: NavItem[]; more: NavItem[] };

/** The pastor reads the same screens; its bar shows the minutes of the reconciliations as Actas. */
const PASTOR = {
  tabs: [HOME, LEDGER, { href: '/conciliacion', label: 'Actas', icon: 'minutes' }],
  more: [MEMBERS, FUNDS, ACCOUNTS, MINISTRIES, LINE_ITEMS, TEAM, AUDIT],
} satisfies { tabs: NavItem[]; more: NavItem[] };

/** `tabs` go in the bar (Más is always its last tab); `more` are listed in Más. */
export function navigationFor(role: Role | null): { tabs: NavItem[]; more: NavItem[] } {
  if (role === 'TREASURER') return TREASURER;
  if (role === 'PASTOR') return PASTOR;
  return { tabs: [], more: [] };
}

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
