import { ENTRY_KINDS } from './entry-kinds';
import { FUND_SIDES } from './fund-ledger-filters';
import { centsFromDecimal, formatPesos } from './money';
import { clockLabel, dayLabel, localDate } from './time';
import { FLAGS } from './flag-registry';
import { legalTextTitle } from './legal-texts';
import type { FlagRegistry } from './flags';
import { MEMBER_TYPE_LABELS } from './members';

export type AuditTone = 'create' | 'edit' | 'void' | 'other';
export type AuditIcon = 'money' | 'edit' | 'user' | 'mail' | 'void' | 'check';
export type AuditSnapshot = Record<string, unknown> | null | undefined;

export type ActionLabel = {
  sentence: string;
  badge: string;
  title: string;
  tone: AuditTone;
  icon: AuditIcon;
};

const ENTRY_NOUN: Record<string, string> = {
  INCOME: 'un ingreso',
  EXPENSE: 'un gasto',
  FUND_TRANSFER: 'un traslado entre fondos',
  ACCOUNT_TRANSFER: 'un traslado entre cuentas',
  CHANNEL_TRANSFER: 'un traslado entre cuentas',
  OPENING_BALANCE: 'un saldo inicial',
  REVERSAL: 'una anulación',
};

const capital = (text: string) => text.charAt(0).toLocaleUpperCase('es') + text.slice(1);

type Noun = readonly [phrase: string, title: string, ending: 'o' | 'a'];
const noun = (phrase: string, ending: 'o' | 'a' = 'o'): Noun => [phrase, capital(phrase.replace(/^(un|una) /, '')), ending];

const FUND = noun('un fondo');
const MINISTRY = noun('un ministerio');
const LINE_ITEM = noun('un rubro');
const MEMBER = noun('un miembro');
const ACCOUNT = noun('una cuenta', 'a');
const OUTFLOW = noun('una salida', 'a');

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

const TABLE_NOUN: Record<string, string> = { LEDGER: 'el Libro', FUND_LEDGER: 'el Libro del fondo', MEMBERS: 'la lista de Miembros' };

const CATALOGS: Record<string, Noun> = { fund: FUND, ministry: MINISTRY, lineItem: LINE_ITEM };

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

  if (entity === 'outflow') {
    if (verb === 'created') return build(OUTFLOW, 'created', { sentence: 'registró una salida', participle: 'registrada', icon: 'money' });
    if (verb === 'updated' || verb === 'deleted') return build(OUTFLOW, verb);
  }

  if (entity === 'moneyAccount') {
    if (verb === 'activated') return build(ACCOUNT, 'activated', { sentence: 'reactivó una cuenta', participle: 'reactivada' });
    if (verb && verb in VERBS) return build(ACCOUNT, verb as keyof typeof VERBS, { icon: verb === 'created' ? 'check' : undefined });
  }

  switch (entry.action) {
    case 'church.created':
      return label('creó la iglesia', 'Iglesia creada', 'create', 'check');
    case 'church.detailsChanged':
      return label('cambió los datos de la iglesia', 'Datos de la iglesia cambiados', 'edit', 'edit');
    case 'church.exported':
      return label('descargó la copia en Excel', 'Copia en Excel descargada', 'other', 'check');
    case 'church.tableDownloaded': {
      const table = TABLE_NOUN[String(entry.after?.table)] ?? 'una tabla';
      return label(`descargó ${table} en Excel`, 'Tabla descargada en Excel', 'other', 'check');
    }
    case 'church.withdrawn':
      return label('retiró la iglesia de Alfolí', 'Iglesia retirada', 'edit', 'edit');
    case 'church.reactivated':
      return label('reactivó la iglesia', 'Iglesia reactivada', 'edit', 'check');
    case 'church.legendDownloaded':
      return label('descargó la leyenda del sobre', 'Leyenda del sobre descargada', 'other', 'check');
    case 'church.firstStepsClosed':
      return label('cerró la guía de primeros pasos', 'Guía de primeros pasos cerrada', 'other', 'check');
    case 'privacy.accepted':
      return label('aceptó el aviso de privacidad', 'Aviso de privacidad aceptado', 'create', 'check');
    case 'legal.accepted':
      return label('aceptó un texto legal', 'Texto legal aceptado', 'create', 'check');
    case 'member.created':
      return build(MEMBER, 'added', { participle: 'agregado', icon: 'user' });
    case 'member.updated':
    case 'member.activated':
    case 'member.deactivated':
      return { ...build(MEMBER, entry.action.slice('member.'.length) as 'updated', { icon: 'user' }), tone: 'edit' };
    case 'member.claimSet':
      return label('marcó un miembro con reclamo en trámite', 'Reclamo en trámite marcado', 'edit', 'user');
    case 'member.claimCleared':
      return label('quitó el reclamo en trámite de un miembro', 'Reclamo en trámite quitado', 'edit', 'user');
    case 'invitation.created':
      return label('invitó a un pastor', 'Pastor invitado', 'create', 'mail');
    case 'invitation.resent':
      return label('reenvió la invitación de un pastor', 'Invitación reenviada', 'edit', 'mail');
    case 'invitation.accepted':
      return label('aceptó la invitación', 'Invitación aceptada', 'create', 'check');
    case 'reconciliation.opened':
      return label('abrió una conciliación', 'Conciliación abierta', 'create', 'check');
    case 'reconciliation.titleChanged':
      return label('cambió el título de una conciliación', 'Título cambiado', 'edit', 'edit');
    case 'reconciliation.realMoneyNoted':
      return label('anotó la plata real', 'Plata real anotada', 'edit', 'money');
    case 'reconciliation.countedCashNoted':
      return label('anotó el efectivo contado', 'Efectivo contado anotado', 'edit', 'money');
    case 'reconciliation.attendeesNoted':
      return label('anotó los presentes', 'Presentes anotados', 'edit', 'user');
    case 'reconciliation.joined':
      return label('unió a la conciliación abierta lo anotado sin conexión', 'Conciliación unida', 'edit', 'check');
    case 'reconciliation.changeOverwritten':
      return label('pisó un cambio hecho desde otro dispositivo', 'Cambio pisado', 'edit', 'edit');
    case 'reconciliation.titheTransferAdjusted':
      return label('ajustó el traslado al Diezmo de diezmos', 'Traslado al Diezmo de diezmos ajustado', 'edit', 'money');
    case 'reconciliation.closed':
      return label('cerró una conciliación', 'Conciliación cerrada', 'create', 'check');
    case 'reconciliation.deleted':
      return label('borró una conciliación', 'Conciliación borrada', 'void', 'void');
    case 'reconciliation.distributionLineAdded':
      return label('agregó una línea al reparto', 'Línea del reparto agregada', 'create', 'money');
    case 'reconciliation.distributionLineChanged':
      return label('cambió una línea del reparto', 'Línea del reparto cambiada', 'edit', 'money');
    case 'reconciliation.distributionLineRemoved':
      return label('quitó una línea del reparto', 'Línea del reparto quitada', 'void', 'void');
    case 'flag.enabled':
      return label('encendió una función', 'Función encendida', 'edit', 'check');
    case 'flag.disabled':
      return label('apagó una función', 'Función apagada', 'edit', 'edit');
    case 'user.passwordChanged':
      return label('cambió su clave', 'Clave cambiada', 'edit', 'edit');
    case 'user.passwordReset':
      return label('cambió su clave con el enlace del correo', 'Clave cambiada', 'edit', 'edit');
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
  ...MEMBER_TYPE_LABELS,
  REGULAR: 'Fondo',
  GENERAL: 'Fondo General',
  TITHES: 'Fondo de diezmos',
  OFFERINGS: 'Fondo de ofrendas',
  TITHE_OF_TITHES: 'Diezmo de diezmos',
  PAYMENT: 'Pago',
  TRANSFER: 'Traslado a un fondo',
} as Record<string, string>;
const LINE_ITEM_KIND = { REGULAR: 'Regular', TITHE_OF_TITHES: 'Diezmo de diezmos', PAYROLL: 'Nómina', OTHER_EXPENSES: 'Otros gastos' } as Record<string, string>;
const MINISTRY_KIND = { REGULAR: 'Regular', ADMINISTRATION: 'Administración', PRAISE: 'Alabanzas' } as Record<string, string>;
const ROLE = { TREASURER: 'Tesorero', PASTOR: 'Pastor' } as Record<string, string>;
const STATUS = { OPEN: 'Abierta', CLOSED: 'Cerrada', ACTIVE: 'Activos', INACTIVE: 'Desactivados' } as Record<string, string>;
const YES_NO = (value: unknown) => (value ? 'Sí' : 'No');
const GONE = 'Ya no existe';

const DECLARED: FlagRegistry = FLAGS;
export const flagLabel = (key: string): string => (Object.hasOwn(DECLARED, key) ? DECLARED[key].description : key);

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
  nit: plain('NIT'),
  city: plain('Ciudad'),
  address: plain('Dirección'),
  phone: plain('Teléfono'),
  email: plain('Correo'),
  representative: plain('Representante legal o pastor responsable'),
  contact: plain('Contacto para consultas'),
  claimSince: { label: 'Reclamo en trámite desde', text: (value) => dayLabel(String(value).slice(0, 10)) },
  active: { label: 'Estado', text: (value) => (value ? 'Activo' : 'Desactivado') },
  restricted: { label: 'Restringido', text: YES_NO },
  role: mapped('Rol', ROLE),
  noticeVersion: plain('Versión del aviso'),
  textType: { label: 'Texto', text: (value) => legalTextTitle(String(value)) },
  textVersion: plain('Versión del texto'),
  legend: mapped('Leyenda', { ENVELOPE: 'Sobre', STAMP: 'Sello' }),
  legendFormat: mapped('Cómo', { TEXT: 'Texto descargado', PRINT: 'Impresa' }),
  representsChurch: { label: 'Declaró que actúa en nombre de la iglesia', text: YES_NO },
  flag: { label: 'Función', text: (value) => flagLabel(String(value)) },
  enabled: { label: 'Encendida', text: YES_NO },
  operator: plain('Operador'),
  status: mapped('Estado', STATUS),
  table: mapped('Tabla', { LEDGER: 'Libro', FUND_LEDGER: 'Libro del fondo', MEMBERS: 'Miembros' }),
  search: plain('Búsqueda'),
  sides: {
    label: 'Sentido',
    text: (value) => (Array.isArray(value) ? value : [value]).map((side) => FUND_SIDES.find((item) => item.id === side)?.label ?? String(side)).join(', '),
  },
  kinds: {
    label: 'Tipo',
    text: (value) => (Array.isArray(value) ? value : [value]).map((kind) => ENTRY_KINDS.find((item) => item.id === kind)?.name ?? String(kind)).join(', '),
  },
  entryStatus: mapped('Estado', { PENDING: 'Pendientes', RECONCILED: 'Conciliados' }),
  from: { label: 'Desde', text: (value) => dayLabel(String(value).slice(0, 10)) },
  to: { label: 'Hasta', text: (value) => dayLabel(String(value).slice(0, 10)) },
  title: plain('Título'),
  fortnight: { label: 'Quincena', text: (value) => dayLabel(String(value).slice(0, 10)) },
  balancesDate: { label: 'Fecha de los saldos', text: (value) => dayLabel(String(value).slice(0, 10)) },
  meetingDate: { label: 'Reunión', text: (value) => dayLabel(String(value).slice(0, 10)) },
  opening: { label: 'Saldos iniciales', text: YES_NO },
  attendeeIds: count('Presentes'),
  part: mapped('Parte', {
    OPEN: 'Apertura',
    TITLE: 'Título',
    ATTENDEES: 'Presentes',
    COUNTED_CASH: 'Efectivo contado',
    REAL_MONEY: 'Plata real',
    DISTRIBUTION: 'Reparto',
  }),
  value: plain('Valor'),
  changedAt: { label: 'Cambio del otro dispositivo', text: (value) => `${dayLabel(localDate(new Date(String(value))))}, ${clockLabel(new Date(String(value)))}` },
  entryIds: count('Movimientos'),
  openingBalance: pesos('Saldo inicial'),
  countedCash: pesos('Efectivo contado'),
  realMoney: pesos('Plata real'),
  realMoneyNote: plain('Nota de la diferencia'),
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

const ACCOUNT_STATE: Field = { label: 'Estado', text: (value) => (value ? 'Activa' : 'Desactivada') };

const HIDDEN = new Set(['invitationId', 'treasurer', 'treasurerId', 'reversalId', 'reversesId', 'lineId', 'joinedId']);

const isEmpty = (value: unknown) => value === null || value === undefined;

export function openingSnapshot(snapshot: AuditSnapshot, balancesDate: string | null): AuditSnapshot {
  if (!snapshot || !('fortnight' in snapshot)) return snapshot;
  return Object.fromEntries(
    Object.entries(snapshot).flatMap(([key, value]) => {
      if (key !== 'fortnight') return [[key, value]];
      return balancesDate && !('balancesDate' in snapshot) ? [['balancesDate', balancesDate]] : [];
    }),
  );
}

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
    const context =
      key === 'part' || (key === 'accountId' && ('realMoney' in (after ?? {}) || 'part' in (after ?? {}))) || (key === 'lineItemId' && 'lineId' in (after ?? before ?? {}));
    if (JSON.stringify(was) === JSON.stringify(is) && !context) continue;
    const ownKind = key === 'kind' ? OWN_KINDS[entity ?? ''] : undefined;
    if (ownKind && [was, is].every((value) => isEmpty(value) || value === 'REGULAR')) continue;
    const field = ownKind
      ? ownKind
      : entity === 'MoneyAccount' && key === 'active'
        ? ACCOUNT_STATE
        : (FIELDS[key] ?? plain(key));
    const change = { field: field.label, before: isEmpty(was) ? null : field.text(was, names), after: isEmpty(is) ? null : field.text(is, names) };
    if (key === 'lineItemId' && context) changes.unshift(change);
    else changes.push(change);
  }
  return changes;
}

export function describeReversal(after: AuditSnapshot): Change[] {
  return describeChanges(null, { amount: after?.amount, reversalReason: after?.reversalReason }, {});
}

export function summarizeChanges(all: readonly Change[], action?: string): string {
  const changes = all.filter((change) => change.before === null || change.before !== change.after);
  if (action === 'user.passwordChanged' || action === 'user.passwordReset') return 'Sin datos de la clave';
  if (changes.length === 0) return 'Sin datos que mostrar';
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

export function offlineNote(deviceAt: Date | null, at: Date): string | null {
  if (!deviceAt) return null;
  const day = localDate(deviceAt) === localDate(at) ? '' : ` el ${dayLabel(localDate(deviceAt))}`;
  return `Registrado sin conexión${day} a las ${clockLabel(deviceAt)}, enviado a las ${clockLabel(at)}`;
}
