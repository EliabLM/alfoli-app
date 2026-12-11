import { centsFromDecimal, formatPesos } from './money';
import { dayLabel } from './time';

/**
 * How the audit log reads to a person (spec #1, stories 58 and 59): what was
 * done, in Spanish, and what changed. Pure: no database or framework. The log
 * keeps ids and codes; the treasury service resolves the ids to names and
 * these functions write the words.
 */

export type AuditTone = 'create' | 'edit' | 'void' | 'other';
export type AuditIcon = 'money' | 'edit' | 'user' | 'mail' | 'void' | 'check';
export type AuditSnapshot = Record<string, unknown> | null | undefined;

export type ActionLabel = {
  /** After the name of who did it: «editó un ingreso». */
  sentence: string;
  /** The tag of the desktop table: «Editó un ingreso». */
  badge: string;
  /** The heading of the detail: «Ingreso editado». */
  title: string;
  tone: AuditTone;
  icon: AuditIcon;
};

const ENTRY_NOUN: Record<string, string> = {
  INCOME: 'un ingreso',
  EXPENSE: 'un gasto',
  FUND_TRANSFER: 'un traslado entre fondos',
  ACCOUNT_TRANSFER: 'un traslado entre cuentas',
  // The name it had in the logs written before (spec 155): they are never rewritten.
  CHANNEL_TRANSFER: 'un traslado entre cuentas',
  OPENING_BALANCE: 'un saldo inicial',
  REVERSAL: 'una anulación',
};

const capital = (text: string) => text.charAt(0).toLocaleUpperCase('es') + text.slice(1);

/** A noun is `[«un fondo», «Fondo», 'o']`: the article phrase, the title noun and its gender ending. */
type Noun = readonly [phrase: string, title: string, ending: 'o' | 'a'];
const noun = (phrase: string, ending: 'o' | 'a' = 'o'): Noun => [phrase, capital(phrase.replace(/^(un|una) /, '')), ending];

const FUND = noun('un fondo');
const MINISTRY = noun('un ministerio');
const LINE_ITEM = noun('un rubro');
const MEMBER = noun('un miembro');
const ACCOUNT = noun('una cuenta', 'a');
const OUTFLOW = noun('una salida', 'a');

/** verb → [past tense, participle stem]; the participle takes the gender of the noun. */
const VERBS = {
  created: ['creó', 'cread', 'create'],
  renamed: ['renombró', 'renombrad', 'edit'],
  activated: ['activó', 'activad', 'edit'],
  deactivated: ['desactivó', 'desactivad', 'edit'],
  restricted: ['restringió', 'restringid', 'edit'],
  deleted: ['borró', 'borrad', 'void'],
  updated: ['editó', 'editad', 'edit'],
  added: ['agregó', 'agregad', 'create'],
} as const;

function build(
  [phrase, title, ending]: Noun,
  verb: keyof typeof VERBS,
  options: { sentence?: string; participle?: string; tone?: AuditTone; icon?: AuditIcon } = {},
): ActionLabel {
  const [past, stem, tone] = VERBS[verb];
  const sentence = options.sentence ?? `${past} ${phrase}`;
  const participle = options.participle ?? `${stem}${ending}`;
  return {
    sentence,
    badge: capital(sentence),
    title: `${title} ${participle}`,
    tone: options.tone ?? tone,
    icon: options.icon ?? (tone === 'create' ? 'money' : tone === 'void' ? 'void' : 'edit'),
  };
}

const label = (sentence: string, title: string, tone: AuditTone, icon: AuditIcon): ActionLabel => ({
  sentence,
  badge: capital(sentence),
  title,
  tone,
  icon,
});

const CATALOGS: Record<string, Noun> = { fund: FUND, ministry: MINISTRY, lineItem: LINE_ITEM };

/** Names what an audit entry did. An action it does not know reads as a plain change, never as its code. */
export function describeAction(entry: { action: string; before?: AuditSnapshot; after?: AuditSnapshot }): ActionLabel {
  const [entity, verb] = entry.action.split('.');

  if (entity === 'entry') {
    const type = String((entry.after ?? entry.before)?.type ?? '');
    const phrase = ENTRY_NOUN[type] ?? 'un movimiento';
    const entryNoun = noun(phrase, type === 'REVERSAL' ? 'a' : 'o');
    switch (verb) {
      case 'created':
        return build(entryNoun, 'created', { sentence: `registró ${phrase}`, participle: 'registrado', icon: 'money' });
      case 'updated':
        return build(entryNoun, 'updated');
      case 'deleted':
        return build(entryNoun, 'deleted', { tone: 'void' });
      case 'reversed':
        return build(entryNoun, 'deleted', { sentence: `anuló ${phrase}`, participle: 'anulado', tone: 'void' });
    }
  }

  if (entity in CATALOGS) {
    const catalog = CATALOGS[entity];
    if (verb === 'unrestricted') {
      return label('quitó la restricción de un fondo', 'Fondo sin restricción', 'edit', 'edit');
    }
    if (verb && verb in VERBS) return build(catalog, verb as keyof typeof VERBS, { icon: verb === 'created' ? 'check' : undefined });
  }

  // Salida of a set-aside fund (issue 170): it is recorded, as a movement of the book is.
  if (entity === 'outflow') {
    if (verb === 'created') return build(OUTFLOW, 'created', { sentence: 'registró una salida', participle: 'registrada', icon: 'money' });
    if (verb === 'updated' || verb === 'deleted') return build(OUTFLOW, verb);
  }

  if (entity === 'moneyAccount') {
    // A deactivated account is «reactivated», as its button says.
    if (verb === 'activated') return build(ACCOUNT, 'activated', { sentence: 'reactivó una cuenta', participle: 'reactivada' });
    if (verb && verb in VERBS) return build(ACCOUNT, verb as keyof typeof VERBS, { icon: verb === 'created' ? 'check' : undefined });
  }

  switch (entry.action) {
    case 'church.created':
      return label('creó la iglesia', 'Iglesia creada', 'create', 'check');
    case 'privacy.accepted':
      return label('aceptó el aviso de privacidad', 'Aviso de privacidad aceptado', 'create', 'check');
    case 'member.created':
      return build(MEMBER, 'added', { participle: 'agregado', icon: 'user' });
    case 'member.updated':
    case 'member.activated':
    case 'member.deactivated':
      return { ...build(MEMBER, entry.action.slice('member.'.length) as 'updated', { icon: 'user' }), tone: 'edit' };
    case 'invitation.created':
      return label('invitó a un pastor', 'Pastor invitado', 'create', 'mail');
    case 'invitation.resent':
      return label('reenvió la invitación de un pastor', 'Invitación reenviada', 'edit', 'mail');
    case 'invitation.accepted':
      return label('aceptó la invitación', 'Invitación aceptada', 'create', 'check');
    case 'reconciliation.opened':
      return label('abrió una conciliación', 'Conciliación abierta', 'create', 'check');
    case 'reconciliation.realMoneyNoted':
      return label('anotó la plata real', 'Plata real anotada', 'edit', 'money');
    case 'reconciliation.countedCashNoted':
      return label('anotó el efectivo contado', 'Efectivo contado anotado', 'edit', 'money');
    case 'reconciliation.titheTransferAdjusted':
      return label('ajustó el traslado al Diezmo de diezmos', 'Traslado al Diezmo de diezmos ajustado', 'edit', 'money');
    case 'reconciliation.closed':
      return label('cerró una conciliación', 'Conciliación cerrada', 'create', 'check');
    // The distribution of an open reconciliation (issue 164), one line at a time.
    case 'reconciliation.distributionLineAdded':
      return label('agregó una línea al reparto', 'Línea del reparto agregada', 'create', 'money');
    case 'reconciliation.distributionLineChanged':
      return label('cambió una línea del reparto', 'Línea del reparto cambiada', 'edit', 'money');
    case 'reconciliation.distributionLineRemoved':
      return label('quitó una línea del reparto', 'Línea del reparto quitada', 'void', 'void');
    case 'user.passwordChanged':
      return label('cambió su clave', 'Clave cambiada', 'edit', 'edit');
    case 'user.nameChanged':
      return label('cambió su nombre', 'Nombre cambiado', 'edit', 'edit');
  }

  return label('hizo un cambio', 'Cambio registrado', 'other', 'edit');
}

export type Change = { field: string; before: string | null; after: string | null };

const CHANNEL = { CASH: 'Efectivo', TRANSFER: 'Transferencia' } as const;
const TYPE = {
  INCOME: 'Ingreso',
  EXPENSE: 'Gasto',
  FUND_TRANSFER: 'Traslado entre fondos',
  ACCOUNT_TRANSFER: 'Traslado entre cuentas',
  CHANNEL_TRANSFER: 'Traslado entre cuentas',
  OPENING_BALANCE: 'Saldo inicial',
  REVERSAL: 'Anulación',
  OUTFLOW: 'Salida',
  PERSON: 'Persona',
  FAMILY: 'Familia',
  REGULAR: 'Fondo',
  GENERAL: 'Fondo General',
  // The logs written before the fund General (issue 162) keep these two.
  TITHES: 'Fondo de diezmos',
  OFFERINGS: 'Fondo de ofrendas',
  TITHE_OF_TITHES: 'Diezmo de diezmos',
  // The type of a line item.
  PAYMENT: 'Pago',
  TRANSFER: 'Traslado a un fondo',
} as Record<string, string>;
const LINE_ITEM_KIND = { REGULAR: 'Regular', TITHE_OF_TITHES: 'Diezmo de diezmos', PAYROLL: 'Nómina', OTHER_EXPENSES: 'Otros gastos' } as Record<string, string>;
const MINISTRY_KIND = { REGULAR: 'Regular', ADMINISTRATION: 'Administración', PRAISE: 'Alabanzas' } as Record<string, string>;
const ROLE = { TREASURER: 'Tesorero', PASTOR: 'Pastor' } as Record<string, string>;
const STATUS = { OPEN: 'Abierta', CLOSED: 'Cerrada' } as Record<string, string>;
const YES_NO = (value: unknown) => (value ? 'Sí' : 'No');
const GONE = 'Ya no existe';

type Field = { label: string; text: (value: unknown, names: Readonly<Record<string, string>>) => string };

const named = (label: string): Field => ({ label, text: (value, names) => names[String(value)] ?? GONE });
const plain = (label: string): Field => ({ label, text: (value) => String(value) });
const mapped = (label: string, words: Record<string, string>): Field => ({
  label,
  text: (value) => words[String(value)] ?? String(value),
});
const pesos = (label: string): Field => ({ label, text: (value) => formatPesos(centsFromDecimal(String(value))) });
const count = (label: string): Field => ({
  label,
  text: (value) => String(Array.isArray(value) ? value.length : value),
});

const FIELDS: Record<string, Field> = {
  type: mapped('Tipo', TYPE),
  kind: mapped('Tipo', TYPE),
  date: { label: 'Fecha', text: (value) => dayLabel(String(value).slice(0, 10)) },
  concept: plain('Concepto'),
  amount: pesos('Monto'),
  fundId: named('Fondo'),
  toFundId: named('Fondo de destino'),
  accountId: named('Cuenta'),
  toAccountId: named('Cuenta de destino'),
  // The logs written before the accounts (spec 155) keep the channel, then called «Medio».
  channel: mapped('Medio', CHANNEL),
  toChannel: mapped('Medio de destino', CHANNEL),
  anonymous: { label: 'Diezmo anónimo', text: YES_NO },
  incomeClass: mapped('Clase', { TITHE: 'Diezmo', OFFERING: 'Ofrenda' }),
  memberId: named('Miembro'),
  ministryId: named('Ministerio'),
  lineItemId: named('Rubro'),
  relatedParty: { label: 'Persona vinculada', text: YES_NO },
  voided: { label: 'Estado', text: (value) => (value ? 'Anulado' : 'Vigente') },
  reversalReason: plain('Motivo'),
  name: plain('Nombre'),
  active: { label: 'Estado', text: (value) => (value ? 'Activo' : 'Desactivado') },
  restricted: { label: 'Restringido', text: YES_NO },
  role: mapped('Rol', ROLE),
  noticeVersion: plain('Versión del aviso'),
  status: mapped('Estado', STATUS),
  fortnight: { label: 'Quincena', text: (value) => dayLabel(String(value).slice(0, 10)) },
  balancesDate: { label: 'Fecha de los saldos', text: (value) => dayLabel(String(value).slice(0, 10)) },
  meetingDate: { label: 'Reunión', text: (value) => dayLabel(String(value).slice(0, 10)) },
  opening: { label: 'Saldos iniciales', text: YES_NO },
  attendeeIds: count('Presentes'),
  entryIds: count('Movimientos'),
  openingBalance: pesos('Saldo inicial'),
  countedCash: pesos('Efectivo contado'),
  realMoney: pesos('Plata real'),
  realMoneyNote: plain('Nota de la diferencia'),
  // The logs written before the real money went by account (spec 155).
  realCash: pesos('Efectivo real'),
  cashNote: plain('Nota del efectivo'),
  realTransfer: pesos('Plata real en transferencia'),
  transferNote: plain('Nota de la transferencia'),
  titheTransfer: pesos('Traslado al Diezmo de diezmos'),
  titheProposal: pesos('Propuesta del 10 %'),
  lineItems: { label: 'Rubros', text: (value) => (Array.isArray(value) ? value.join(', ') : String(value)) },
  funds: { label: 'Fondos', text: (value) => (Array.isArray(value) ? value.join(', ') : String(value)) },
  ministries: { label: 'Ministerios', text: (value) => (Array.isArray(value) ? value.join(', ') : String(value)) },
  accounts: { label: 'Cuentas', text: (value) => (Array.isArray(value) ? value.join(', ') : String(value)) },
  // The parts of a line of the distribution divided between accounts (issue 164).
  parts: {
    label: 'Cuentas y montos',
    text: (value, names) =>
      (Array.isArray(value) ? value : [])
        .map((part: { accountId?: unknown; amount?: unknown }) => `${names[String(part.accountId)] ?? GONE} ${formatPesos(centsFromDecimal(String(part.amount)))}`)
        .join(' + '),
  },
};

const OWN_KINDS: Record<string, Field> = {
  Ministry: mapped('Tipo', MINISTRY_KIND),
  LineItem: mapped('Rubro fijo', LINE_ITEM_KIND),
};

/** An account is feminine. */
const ACCOUNT_STATE: Field = { label: 'Estado', text: (value) => (value ? 'Activa' : 'Desactivada') };

/** Fields that only repeat what the row already says, or that must not be shown. */
const HIDDEN = new Set(['invitationId', 'treasurer', 'reversalId', 'reversesId', 'lineId']);

const isEmpty = (value: unknown) => value === null || value === undefined;

/**
 * A snapshot of the opening reconciliation as the log shows it: it is told by
 * the date of the balances, never by a fortnight. `balancesDate` is the one of
 * the balances today, as it was not known yet when it was opened.
 */
export function openingSnapshot(snapshot: AuditSnapshot, balancesDate: string | null): AuditSnapshot {
  if (!snapshot || !('fortnight' in snapshot)) return snapshot;
  return Object.fromEntries(
    Object.entries(snapshot).flatMap(([key, value]) => {
      if (key !== 'fortnight') return [[key, value]];
      return balancesDate && !('balancesDate' in snapshot) ? [['balancesDate', balancesDate]] : [];
    }),
  );
}

/**
 * What changed between two snapshots, as the log shows it: only the fields that
 * changed (all of them when there is no `before`, or no `after`), in words, with
 * the ids of funds, members and so on resolved to names by `names`. `entity` is
 * what the log entry is about: ministries and line items have kinds of their own.
 */
export function describeChanges(
  before: AuditSnapshot,
  after: AuditSnapshot,
  names: Readonly<Record<string, string>>,
  entity?: string,
): Change[] {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].filter((key) => !HIDDEN.has(key));
  const changes: Change[] = [];
  for (const key of keys) {
    const [was, is] = [before?.[key], after?.[key]];
    if (isEmpty(was) && isEmpty(is)) continue;
    // The real money is of one account: it is said even though it is not what changed.
    // So is the line item of a line of the distribution: it says which line changed.
    const context = (key === 'accountId' && 'realMoney' in (after ?? {})) || (key === 'lineItemId' && 'lineId' in (after ?? before ?? {}));
    if (JSON.stringify(was) === JSON.stringify(is) && !context) continue;
    const ownKind = key === 'kind' ? OWN_KINDS[entity ?? ''] : undefined;
    // That a ministry or a line item is a regular one says nothing.
    if (ownKind && [was, is].every((value) => isEmpty(value) || value === 'REGULAR')) continue;
    const field = ownKind
      ? ownKind
      : entity === 'MoneyAccount' && key === 'active'
        ? ACCOUNT_STATE
        : (FIELDS[key] ?? plain(key));
    const change = { field: field.label, before: isEmpty(was) ? null : field.text(was, names), after: isEmpty(is) ? null : field.text(is, names) };
    // The line item names the line of the distribution: it goes first, whatever order the database kept the keys in.
    if (key === 'lineItemId' && context) changes.unshift(change);
    else changes.push(change);
  }
  return changes;
}

/** What the phone shows of a reversal: how much it was and why, with nothing "before". */
export function describeReversal(after: AuditSnapshot): Change[] {
  return describeChanges(null, { amount: after?.amount, reversalReason: after?.reversalReason }, {});
}

/** One line for what changed, to read before opening the detail: «2 datos cambiaron: monto, cuenta». */
export function summarizeChanges(all: readonly Change[], action?: string): string {
  // What is there only to say what it is about did not change.
  const changes = all.filter((change) => change.before === null || change.before !== change.after);
  // The log keeps nothing of a password, and says so instead of looking incomplete.
  if (action === 'user.passwordChanged') return 'Sin datos de la clave';
  if (changes.length === 0) return 'Sin datos que mostrar';
  // A name reads whole: the log says both instead of only that it changed.
  if (action === 'user.nameChanged') return `Antes: ${changes[0].before} · Después: ${changes[0].after}`;
  if (changes.every((change) => change.before === null)) {
    return `Nuevo: ${changes.slice(0, 2).map((change) => change.after).join(' · ')}`;
  }
  if (changes.every((change) => change.after === null)) {
    return `Se borró: ${changes.slice(0, 2).map((change) => change.before).join(' · ')}`;
  }
  const fields = changes.map((change) => change.field.toLocaleLowerCase('es')).join(', ');
  return changes.length === 1 ? `1 dato cambió: ${fields}` : `${changes.length} datos cambiaron: ${fields}`;
}
