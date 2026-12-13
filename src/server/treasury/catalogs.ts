import { randomUUID } from 'node:crypto';
import {
  planItemActive,
  planItemDeletion,
  planItemRename,
  planNewItem,
  type CatalogItem,
  type CatalogNoun,
  type ItemChangeResult,
  type MinistryKind,
} from '@/domain/catalog';
import {
  byCatalogOrder,
  planFundLineItem,
  planLineItemEdit,
  planNewLineItem,
  type LineItem,
  type LineItemInput,
  type NewLineItem,
} from '@/domain/line-items';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { asTreasurer, changedFields, inChurchOf, orNameTaken, orThrow, type WriteContext } from './context';
import { countDistributionLines } from './distribution';
import { loadFunds } from './funds';

type Catalog<T extends CatalogItem> = {
  noun: CatalogNoun;
  entity: string;
  prefix: string;
  load: (tx: Tx) => Promise<T[]>;
  update: (tx: Tx, id: string, data: Partial<T>) => Promise<T>;
  remove: (tx: Tx, id: string) => Promise<void>;
  countEntries: (tx: Tx, id: string) => Promise<number>;
  countDistributionLines: (tx: Tx, id: string) => Promise<number>;
  defaultOf?: (tx: Tx, id: string) => Promise<string[]>;
  snapshot: (item: T) => Record<string, string | boolean | null>;
};

const byName = (a: CatalogItem, b: CatalogItem) => a.name.localeCompare(b.name, 'es');

const MINISTRY_FIELDS = { id: true, name: true, kind: true, active: true } as const;

const toMinistry = (row: { id: string; name: string; kind: MinistryKind; active: boolean }): CatalogItem => ({
  ...row,
  protected: row.kind === 'ADMINISTRATION',
});

const ministries: Catalog<CatalogItem> = {
  noun: 'ministerio',
  entity: 'Ministry',
  prefix: 'ministry',
  load: async (tx) => (await tx.ministry.findMany({ select: MINISTRY_FIELDS })).map(toMinistry).sort(byName),
  update: async (tx, id, { name, active }) =>
    toMinistry(await tx.ministry.update({ where: { id }, data: { name, active }, select: MINISTRY_FIELDS })),
  remove: async (tx, id) => {
    await tx.ministry.delete({ where: { id } });
  },
  countEntries: (tx, id) => tx.entry.count({ where: { ministryId: id } }),
  countDistributionLines: (tx, id) => countDistributionLines(tx, { ministryId: id }),
  defaultOf: async (tx, id) =>
    (await tx.lineItem.findMany({ where: { ministryId: id }, select: { name: true }, orderBy: { name: 'asc' } })).map(
      (lineItem) => lineItem.name,
    ),
  snapshot: ({ name, active, kind = 'REGULAR' }) => ({ name, kind, active }),
};

const LINE_ITEM_FIELDS = { id: true, name: true, active: true, kind: true, type: true, ministryId: true, toFundId: true } as const;

const toLineItem = (row: Omit<LineItem, 'protected'>): LineItem => ({ ...row, protected: row.kind !== 'REGULAR' });

const lineItems: Catalog<LineItem> = {
  noun: 'rubro',
  entity: 'LineItem',
  prefix: 'lineItem',
  load: async (tx) => (await tx.lineItem.findMany({ select: LINE_ITEM_FIELDS })).map(toLineItem).sort(byCatalogOrder),
  update: async (tx, id, { name, active, type, ministryId, toFundId }) =>
    toLineItem(
      await tx.lineItem.update({ where: { id }, data: { name, active, type, ministryId, toFundId }, select: LINE_ITEM_FIELDS }),
    ),
  remove: async (tx, id) => {
    await tx.lineItem.delete({ where: { id } });
  },
  countEntries: (tx, id) => tx.entry.count({ where: { OR: [{ lineItemId: id }, { distributionLine: { lineItemId: id } }] } }),
  countDistributionLines: (tx, id) => countDistributionLines(tx, { lineItemId: id }),
  snapshot: ({ name, kind, type, ministryId, toFundId, active }) => ({ name, kind, type, ministryId, toFundId, active }),
};

function list<T extends CatalogItem>(catalog: Catalog<T>, db: Db, userId: string, options?: { activeOnly?: boolean }): Promise<T[]> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const items = await catalog.load(tx);
    return options?.activeOnly ? items.filter((item) => item.active) : items;
  });
}

async function saveChange<T extends CatalogItem>(
  catalog: Catalog<T>,
  { tx, log }: WriteContext,
  result: ItemChangeResult<T>,
  verb: (before: T, after: T) => string,
): Promise<T> {
  const { before, after } = orThrow(result);
  const { data, previous } = changedFields(before, after);
  if (Object.keys(data).length === 0) return before;
  const item = await orNameTaken(catalog.noun, after.name, () => catalog.update(tx, before.id, data));
  await log({
    action: `${catalog.prefix}.${verb(before, after)}`,
    entity: catalog.entity,
    entityId: item.id,
    before: catalog.snapshot({ ...item, ...previous }),
    after: catalog.snapshot(item),
  });
  return item;
}

function setActive<T extends CatalogItem>(catalog: Catalog<T>, db: Db, userId: string, id: string, active: boolean): Promise<T> {
  return asTreasurer(db, userId, async (context) =>
    saveChange(catalog, context, planItemActive(catalog.noun, await catalog.load(context.tx), id, active), (_, after) =>
      after.active ? 'activated' : 'deactivated',
    ),
  );
}

function remove<T extends CatalogItem>(catalog: Catalog<T>, db: Db, userId: string, id: string): Promise<void> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const { item } = orThrow(
      planItemDeletion(catalog.noun, await catalog.load(tx), id, {
        movementCount: await catalog.countEntries(tx, id),
        distributionCount: await catalog.countDistributionLines(tx, id),
        defaultOf: await catalog.defaultOf?.(tx, id),
      }),
    );
    await catalog.remove(tx, item.id);
    await log({ action: `${catalog.prefix}.deleted`, entity: catalog.entity, entityId: item.id, before: catalog.snapshot(item) });
  });
}

export async function loadEntryCatalogs(tx: Tx) {
  return { ministries: await ministries.load(tx), lineItems: await lineItems.load(tx) };
}

export const listMinistries = (db: Db, userId: string, options?: { activeOnly?: boolean }) =>
  list(ministries, db, userId, options);

export function createMinistry(db: Db, userId: string, input: { name: string }): Promise<CatalogItem> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const { item: planned } = orThrow(planNewItem('ministerio', await ministries.load(tx), input));
    const item = await orNameTaken('ministerio', planned.name, async () =>
      toMinistry(await tx.ministry.create({ data: { id: randomUUID(), churchId, ...planned }, select: MINISTRY_FIELDS })),
    );
    await log({ action: 'ministry.created', entity: 'Ministry', entityId: item.id, after: ministries.snapshot(item) });
    return item;
  });
}

export function renameMinistry(db: Db, userId: string, id: string, name: string): Promise<CatalogItem> {
  return asTreasurer(db, userId, async (context) =>
    saveChange(ministries, context, planItemRename('ministerio', await ministries.load(context.tx), id, name), () => 'renamed'),
  );
}

export const setMinistryActive = (db: Db, userId: string, id: string, active: boolean) =>
  setActive(ministries, db, userId, id, active);
export const deleteMinistry = (db: Db, userId: string, id: string) => remove(ministries, db, userId, id);

const lineItemTargets = async (tx: Tx) => ({ funds: await loadFunds(tx), ministries: await ministries.load(tx) });

export const listLineItems = (db: Db, userId: string, options?: { activeOnly?: boolean }) =>
  list(lineItems, db, userId, options);

async function addLineItem({ tx, churchId, log }: WriteContext, planned: NewLineItem): Promise<LineItem> {
  const item = await orNameTaken('rubro', planned.name, async () =>
    toLineItem(await tx.lineItem.create({ data: { id: randomUUID(), churchId, ...planned }, select: LINE_ITEM_FIELDS })),
  );
  await log({ action: 'lineItem.created', entity: 'LineItem', entityId: item.id, after: lineItems.snapshot(item) });
  return item;
}

export function createLineItem(db: Db, userId: string, input: LineItemInput): Promise<LineItem> {
  return asTreasurer(db, userId, async (context) => {
    const { tx } = context;
    const { item: planned } = orThrow(planNewLineItem(await lineItems.load(tx), input, await lineItemTargets(tx)));
    return addLineItem(context, planned);
  });
}

export async function addFundLineItem(context: WriteContext, fund: { id: string; name: string }): Promise<LineItem> {
  return addLineItem(context, planFundLineItem(await lineItems.load(context.tx), fund));
}

export async function setFundLineItemsActive(context: WriteContext, fundId: string, active: boolean): Promise<void> {
  const items = await lineItems.load(context.tx);
  for (const item of items.filter((candidate) => candidate.toFundId === fundId)) {
    await saveChange(lineItems, context, planItemActive('rubro', items, item.id, active), () => (active ? 'activated' : 'deactivated'));
  }
}

export function updateLineItem(db: Db, userId: string, id: string, input: LineItemInput): Promise<LineItem> {
  return asTreasurer(db, userId, async (context) => {
    const targets = { ...(await lineItemTargets(context.tx)), entryCount: await lineItems.countEntries(context.tx, id) };
    return saveChange(
      lineItems,
      context,
      planLineItemEdit(await lineItems.load(context.tx), id, input, targets),
      (before, after) =>
        before.type === after.type && before.ministryId === after.ministryId && before.toFundId === after.toFundId
          ? 'renamed'
          : 'updated',
    );
  });
}

export const setLineItemActive = (db: Db, userId: string, id: string, active: boolean) =>
  setActive(lineItems, db, userId, id, active);
export const deleteLineItem = (db: Db, userId: string, id: string) => remove(lineItems, db, userId, id);
