import { summarizeChanges, type AuditIcon, type AuditTone, type Change } from '@/domain/audit';
import { clockLabel, localDate, relativeDay } from '@/domain/time';
import type { AuditRow } from '@/server/treasury';

/** One entry of the log as the screens draw it: plain words and strings, ready to cross to the browser. */
export type AuditItem = {
  id: string;
  /** YYYY-MM-DD in the church's time zone; the list groups by it. */
  day: string;
  /** «Hoy, 13-dic-2026» or «12-dic-2026». */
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
  /** What the thing is («Movimiento», «Fondo»), above its name. */
  subject: string;
  what: string;
  /** The thing still exists in the book, so «Ver en el libro» leads somewhere. */
  inLedger: boolean;
  changes: Change[];
  /** Only on a reversal: amount and reason, as the phone shows it. */
  reversal: Change[] | null;
  summary: string;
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
  };
}

export type AuditBatch = { items: AuditItem[]; nextCursor: string | null };
