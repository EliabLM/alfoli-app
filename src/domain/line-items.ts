import { MAX_CATALOG_NAME_LENGTH, planItemRename, planNewItem, type CatalogItem } from './catalog';
import { plainName, type Fund, type Rejection } from './funds';

export type LineItemType = 'PAYMENT' | 'TRANSFER';

export type LineItemKind = 'REGULAR' | 'TITHE_OF_TITHES' | 'PAYROLL' | 'OTHER_EXPENSES';

export type LineItem = CatalogItem & {
  kind: LineItemKind;
  type: LineItemType;
  ministryId: string | null;
  toFundId: string | null;
};

export type NewLineItem = Omit<LineItem, 'id' | 'protected'>;

export type LineItemInput = { name: string; type?: LineItemType; ministryId?: string; toFundId?: string };

export type LineItemTargets = { funds: readonly Fund[]; ministries: readonly CatalogItem[] };

export type NewLineItemResult = { ok: true; item: NewLineItem } | Rejection;
export type LineItemEditResult = { ok: true; before: LineItem; after: LineItem } | Rejection;

type Target = Pick<LineItem, 'type' | 'ministryId' | 'toFundId'>;

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

export function destinationFunds(funds: readonly Fund[]): Fund[] {
  return funds.filter((fund) => fund.active && fund.kind !== 'GENERAL');
}

function planTarget(
  type: LineItemType,
  input: LineItemInput,
  { funds, ministries }: LineItemTargets,
  current?: LineItem,
): ({ ok: true } & Target) | Rejection {
  if (type === 'PAYMENT') {
    const administration = ministries.find((ministry) => ministry.kind === 'ADMINISTRATION');
    const ministryId = input.ministryId ?? current?.ministryId ?? administration?.id;
    if (!ministryId) return reject('Elija el ministerio por defecto.');
    const ministry = ministries.find((candidate) => candidate.id === ministryId);
    if (!ministry) return reject('El ministerio no existe.');
    if (!ministry.active && ministryId !== current?.ministryId) {
      return reject(`El ministerio «${ministry.name}» está desactivado: elija otro.`);
    }
    return { ok: true, type, ministryId, toFundId: null };
  }

  const toFundId = input.toFundId ?? current?.toFundId;
  if (!toFundId) return reject('Elija el fondo de destino.');
  const fund = funds.find((candidate) => candidate.id === toFundId);
  if (!fund) return reject('El fondo no existe.');
  if (fund.kind === 'GENERAL') return reject(`El fondo ${fund.name} no puede ser el destino: de él sale la plata.`);
  if (!fund.active && toFundId !== current?.toFundId) return reject(`El fondo «${fund.name}» está desactivado: elija otro.`);
  return { ok: true, type, ministryId: null, toFundId };
}

export function planNewLineItem(items: readonly LineItem[], input: LineItemInput, targets: LineItemTargets): NewLineItemResult {
  const named = planNewItem('rubro', items, input);
  if (!named.ok) return named;
  const target = planTarget(input.type ?? 'PAYMENT', input, targets);
  if (!target.ok) return target;
  const { type, ministryId, toFundId } = target;
  return { ok: true, item: { ...named.item, kind: 'REGULAR', type, ministryId, toFundId } };
}

export function planLineItemEdit(
  items: readonly LineItem[],
  id: string,
  input: LineItemInput,
  targets: LineItemTargets & { entryCount?: number },
): LineItemEditResult {
  const renamed = planItemRename('rubro', items, id, input.name);
  if (!renamed.ok) return renamed;
  const { before } = renamed;
  const type = input.type ?? before.type;
  if (before.protected && type !== before.type) return reject('Es un rubro fijo: su tipo no cambia.');
  if (type !== before.type && targets.entryCount) {
    return reject(`El rubro «${before.name}» ya tiene movimientos: su tipo no cambia.`);
  }
  if (before.kind === 'TITHE_OF_TITHES' && input.toFundId !== undefined && input.toFundId !== before.toFundId) {
    return reject(`El rubro «${before.name}» siempre traslada al fondo Diezmo de diezmos.`);
  }
  const target = planTarget(type, input, targets, before);
  if (!target.ok) return target;
  const { ministryId, toFundId } = target;
  return { ok: true, before, after: { ...renamed.after, type, ministryId, toFundId } };
}

const RANK: Record<LineItemKind, number> = { TITHE_OF_TITHES: 0, PAYROLL: 1, REGULAR: 2, OTHER_EXPENSES: 3 };

export function byCatalogOrder(a: LineItem, b: LineItem): number {
  return Number(b.active) - Number(a.active) || RANK[a.kind] - RANK[b.kind] || a.name.localeCompare(b.name, 'es');
}

export function planFundLineItem(items: readonly { name: string }[], fund: { id: string; name: string }): NewLineItem {
  const taken = new Set(items.map((item) => plainName(item.name)));
  let name = fund.name;
  for (let number = 1; taken.has(plainName(name)); number += 1) {
    const suffix = number === 1 ? ' (traslado)' : ` (traslado ${number})`;
    name = `${fund.name.slice(0, MAX_CATALOG_NAME_LENGTH - suffix.length).trimEnd()}${suffix}`;
  }
  return { name, kind: 'REGULAR', type: 'TRANSFER', toFundId: fund.id, ministryId: null, active: true };
}
