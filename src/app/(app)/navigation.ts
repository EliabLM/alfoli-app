import type { ChurchFlagKey } from '@/domain/flag-registry';
import { visibleByFlag } from '@/domain/flags';
export type NavIcon = 'home' | 'ledger' | 'reconcile' | 'minutes' | 'members' | 'funds' | 'accounts' | 'ministries' | 'line-items' | 'team' | 'audit' | 'church' | 'legal' | 'envelope' | 'unsent';
export type NavItem = { href: string; label: string; icon: NavIcon; flag?: ChurchFlagKey; group?: string };
export type Role = 'TREASURER' | 'PASTOR';

export const ROLE_LABEL: Record<Role, string> = { TREASURER: 'Tesorero', PASTOR: 'Pastor' };

export const MORE_HREF = '/mas';

export const PROFILE_HREF = '/perfil';

const HOME: NavItem = { href: '/', label: 'Inicio', icon: 'home' };
const LEDGER: NavItem = { href: '/libro', label: 'Libro', icon: 'ledger' };

const MEMBERS: NavItem = { href: '/miembros', label: 'Miembros', icon: 'members' };
const FUNDS: NavItem = { href: '/fondos', label: 'Fondos', icon: 'funds' };
const ACCOUNTS: NavItem = { href: '/cuentas', label: 'Cuentas', icon: 'accounts' };
const MINISTRIES: NavItem = { href: '/ministerios', label: 'Ministerios', icon: 'ministries' };
const LINE_ITEMS: NavItem = { href: '/rubros', label: 'Rubros', icon: 'line-items' };
const TEAM: NavItem = { href: '/equipo', label: 'Equipo', icon: 'team' };
const CHURCH_DETAILS: NavItem = { href: '/iglesia', label: 'Datos de la iglesia', icon: 'church', flag: 'church-details', group: 'La iglesia' };
const LEGAL_TEXTS: NavItem = { href: '/textos-legales', label: 'Textos legales', icon: 'legal', flag: 'legal-texts', group: 'La iglesia' };
const ENVELOPE_LEGEND: NavItem = { href: '/leyenda', label: 'Leyenda del sobre', icon: 'envelope', flag: 'envelope-legend', group: 'La iglesia' };
const UNSENT: NavItem = { href: '/sin-enviar', label: 'Sin enviar', icon: 'unsent', flag: 'offline-mode' };
const AUDIT: NavItem = { href: '/bitacora', label: 'Bitácora', icon: 'audit' };

const TREASURER = {
  tabs: [HOME, LEDGER, { href: '/conciliacion', label: 'Conciliar', icon: 'reconcile' }, MEMBERS],
  more: [UNSENT, FUNDS, ACCOUNTS, MINISTRIES, LINE_ITEMS, TEAM, CHURCH_DETAILS, LEGAL_TEXTS, ENVELOPE_LEGEND, AUDIT],
} satisfies { tabs: NavItem[]; more: NavItem[] };

const PASTOR = {
  tabs: [HOME, LEDGER, { href: '/conciliacion', label: 'Actas', icon: 'minutes' }],
  more: [MEMBERS, FUNDS, ACCOUNTS, MINISTRIES, LINE_ITEMS, TEAM, CHURCH_DETAILS, LEGAL_TEXTS, AUDIT],
} satisfies { tabs: NavItem[]; more: NavItem[] };

export function navigationFor(role: Role | null, enabled: ReadonlySet<string> = new Set()): { tabs: NavItem[]; more: NavItem[] } {
  if (role === 'TREASURER') return filterNavigation(TREASURER, enabled);
  if (role === 'PASTOR') return filterNavigation(PASTOR, enabled);
  return { tabs: [], more: [] };
}

export function filterNavigation<T extends { flag?: string }>(
  navigation: { tabs: T[]; more: T[] },
  enabled: ReadonlySet<string>,
): { tabs: T[]; more: T[] } {
  return { tabs: visibleByFlag(navigation.tabs, enabled), more: visibleByFlag(navigation.more, enabled) };
}

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
