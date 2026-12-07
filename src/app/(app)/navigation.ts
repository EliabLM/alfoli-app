/**
 * Sections of the app by role. The bottom bar (phone) and the side menu
 * (desktop) both read this list, so a new screen is added in one place.
 * Equipo and Bitácora join `more` when their screens exist; the pastor tabs
 * (Libro · Actas · Más) are completed in #9.
 */
export type NavIcon = 'ledger' | 'reconcile' | 'members' | 'funds' | 'ministries' | 'line-items';
export type NavItem = { href: string; label: string; icon: NavIcon };
export type Role = 'TREASURER' | 'PASTOR';

export const MORE_HREF = '/mas';

const LEDGER: NavItem = { href: '/libro', label: 'Libro', icon: 'ledger' };

const TREASURER = {
  tabs: [
    LEDGER,
    { href: '/conciliacion', label: 'Conciliar', icon: 'reconcile' },
    { href: '/miembros', label: 'Miembros', icon: 'members' },
  ],
  more: [
    { href: '/fondos', label: 'Fondos', icon: 'funds' },
    { href: '/ministerios', label: 'Ministerios', icon: 'ministries' },
    { href: '/rubros', label: 'Rubros', icon: 'line-items' },
  ],
} satisfies { tabs: NavItem[]; more: NavItem[] };

/** `tabs` go in the bar (Más is always its last tab); `more` are listed in Más. */
export function navigationFor(role: Role | null): { tabs: NavItem[]; more: NavItem[] } {
  if (role === 'TREASURER') return TREASURER;
  if (role === 'PASTOR') return { tabs: [LEDGER], more: [] };
  return { tabs: [], more: [] };
}

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
