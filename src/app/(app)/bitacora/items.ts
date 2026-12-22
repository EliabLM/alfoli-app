import { offlineNote, summarizeChanges, type AuditIcon, type AuditTone, type Change } from '@/domain/audit';
import type { AuditFilters } from '@/domain/audit-filters';
import type { Page } from '@/domain/pagination';
import { clockLabel, localDate, relativeDay } from '@/domain/time';
import type { AuditRow } from '@/server/treasury';

export type AuditItem = {
  id: string;
  day: string;
  dayText: string;
  time: string;
  who: string;
  role: string | null;
  action: string;
  sentence: string;
  badge: string;
  title: string;
  tone: AuditTone;
  icon: AuditIcon;
  subject: string;
  what: string;
  inLedger: boolean;
  changes: Change[];
  reversal: Change[] | null;
  summary: string;
  offline: string | null;
};

const ROLE = { TREASURER: 'Tesorero', PASTOR: 'Pastor' } as const;
const SUBJECT: Record<string, string> = {
  Entry: 'Movimiento',
  Outflow: 'Salida',
  Fund: 'Fondo',
  Ministry: 'Ministerio',
  LineItem: 'Rubro',
  Member: 'Miembro',
  Invitation: 'Invitación',
  Membership: 'Persona',
  Reconciliation: 'Conciliación',
  Church: 'Iglesia',
  PrivacyAcceptance: 'Aviso de privacidad',
  User: 'Persona',
};

export function toAuditItem(row: AuditRow, today: string): AuditItem {
  const day = localDate(row.at);
  return {
    id: row.id,
    day,
    dayText: relativeDay(day, today),
    time: clockLabel(row.at),
    who: row.who.name,
    role: row.who.role ? ROLE[row.who.role] : null,
    action: row.action,
    sentence: row.label.sentence,
    badge: row.label.badge,
    title: row.label.title,
    tone: row.label.tone,
    icon: row.label.icon,
    subject: SUBJECT[row.entity] ?? 'Elemento',
    what: row.what,
    inLedger: row.entity === 'Entry' && row.action !== 'entry.deleted',
    changes: row.changes,
    reversal: row.reversal,
    summary: summarizeChanges(row.changes, row.action),
    offline: offlineNote(row.deviceAt, row.at),
  };
}

export type AuditBook = {
  page: Page<AuditItem>;
  query: string;
  revision: number;
  filters: AuditFilters;
  people: { id: string; name: string }[];
};
