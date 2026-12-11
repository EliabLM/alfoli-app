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
import type { LineItem, LineItemInput } from '@/domain/line-items';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { asTreasurer, inChurchOf, orNameTaken, orThrow, type WriteContext } from './context';

// ---------------------------------------------------------------------------
// Ministries and line items (rubros): two catalogs with the same rules
// ---------------------------------------------------------------------------

/** What differs between the two catalogs: the words, the table and the audit names. */
type Catalog = {
  noun: CatalogNoun;
  entity: string;
  prefix: string;
  load: (tx: Tx) => Promise<CatalogItem[]>;
  create: (tx: Tx, data: { id: string; churchId: string; name: string; active: boolean }) => Promise<CatalogItem>;
  update: (tx: Tx, item: CatalogItem) => Promise<CatalogItem>;
  remove: (tx: Tx, id: string) => Promise<void>;
  /** Entries that use the item; the foreign keys (ON DELETE RESTRICT) back the rule in the database. */
  countEntries: (tx: Tx, id: string) => Promise<number>;
  /** What the audit log keeps of an item. */
  snapshot: (item: CatalogItem) => Record<string, string | boolean>;
};

const byName = (a: CatalogItem, b: CatalogItem) => a.name.localeCompare(b.name, 'es');

const MINISTRY_FIELDS = { id: true, name: true, kind: true, active: true } as const;

const toMinistry = (row: { id: string; name: string; kind: MinistryKind; active: boolean }): CatalogItem => ({
  ...row,
  protected: row.kind === 'ADMINISTRATION',
});

const ministries: Catalog = {
  noun: 'ministerio',
  entity: 'Ministry',
  prefix: 'ministry',
  load: async (tx) => (await tx.ministry.findMany({ select: MINISTRY_FIELDS })).map(toMinistry).sort(byName),
  create: async (tx, data) => toMinistry(await tx.ministry.create({ data, select: MINISTRY_FIELDS })),
  // The kind never changes: only the name and the active flag do.
  update: async (tx, { id, name, active }) =>
    toMinistry(await tx.ministry.update({ where: { id }, data: { name, active }, select: MINISTRY_FIELDS })),
  remove: async (tx, id) => {
    await tx.ministry.delete({ where: { id } });
  },
  countEntries: (tx, id) => tx.entry.count({ where: { ministryId: id } }),
  snapshot: ({ name, active, kind = 'REGULAR' }) => ({ name, kind, active }),
};

const LINE_ITEM_FIELDS = { id: true, name: true, active: true } as const;

const toLineItem = (row: { id: string; name: string; active: boolean }): CatalogItem => ({ ...row, protected: false });

const lineItems: Catalog = {
  noun: 'rubro',
  entity: 'LineItem',
  prefix: 'lineItem',
  load: async (tx) => (await tx.lineItem.findMany({ select: LINE_ITEM_FIELDS })).map(toLineItem).sort(byName),
  create: async (tx, data) => toLineItem(await tx.lineItem.create({ data, select: LINE_ITEM_FIELDS })),
  update: async (tx, { id, name, active }) =>
    toLineItem(await tx.lineItem.update({ where: { id }, data: { name, active }, select: LINE_ITEM_FIELDS })),
  remove: async (tx, id) => {
    await tx.lineItem.delete({ where: { id } });
  },
  countEntries: (tx, id) => tx.entry.count({ where: { lineItemId: id } }),
  snapshot: ({ name, active }) => ({ name, active }),
};

/** The items of the user's church, by name; `activeOnly` leaves out the deactivated ones, for new movements. */
function list(catalog: Catalog, db: Db, userId: string, options?: { activeOnly?: boolean }): Promise<CatalogItem[]> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const items = await catalog.load(tx);
    return options?.activeOnly ? items.filter((item) => item.active) : items;
  });
}

function create(catalog: Catalog, db: Db, userId: string, input: { name: string }): Promise<CatalogItem> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const { item: planned } = orThrow(planNewItem(catalog.noun, await catalog.load(tx), input));
    const item = await orNameTaken(catalog.noun, planned.name, () =>
      catalog.create(tx, { id: randomUUID(), churchId, ...planned }),
    );
    await log({ action: `${catalog.prefix}.created`, entity: catalog.entity, entityId: item.id, after: catalog.snapshot(item) });
    return item;
  });
}

/** Saves a planned change to an item and logs it; a change that changes nothing saves and logs nothing. */
async function saveChange(
  catalog: Catalog,
  { tx, log }: WriteContext,
  result: ItemChangeResult,
  verb: (after: CatalogItem) => string,
): Promise<CatalogItem> {
  const { before, after } = orThrow(result);
  const [was, is] = [catalog.snapshot(before), catalog.snapshot(after)];
  if (JSON.stringify(was) === JSON.stringify(is)) return before;
  const item = await orNameTaken(catalog.noun, after.name, () => catalog.update(tx, after));
  await log({
    action: `${catalog.prefix}.${verb(after)}`,
    entity: catalog.entity,
    entityId: item.id,
    before: was,
    after: is,
  });
  return item;
}

function rename(catalog: Catalog, db: Db, userId: string, id: string, name: string): Promise<CatalogItem> {
  return asTreasurer(db, userId, async (context) =>
    saveChange(catalog, context, planItemRename(catalog.noun, await catalog.load(context.tx), id, name), () => 'renamed'),
  );
}

function setActive(catalog: Catalog, db: Db, userId: string, id: string, active: boolean): Promise<CatalogItem> {
  return asTreasurer(db, userId, async (context) =>
    saveChange(catalog, context, planItemActive(catalog.noun, await catalog.load(context.tx), id, active), (after) =>
      after.active ? 'activated' : 'deactivated',
    ),
  );
}

/** Deletes an item no movement uses; one with movements is only deactivated (story 18). */
function remove(catalog: Catalog, db: Db, userId: string, id: string): Promise<void> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const { item } = orThrow(
      planItemDeletion(catalog.noun, await catalog.load(tx), id, { movementCount: await catalog.countEntries(tx, id) }),
    );
    await catalog.remove(tx, item.id);
    await log({ action: `${catalog.prefix}.deleted`, entity: catalog.entity, entityId: item.id, before: catalog.snapshot(item) });
  });
}

/** Both catalogs as the ledger reads them, to name the ministry and the line item of each entry. */
export async function loadEntryCatalogs(tx: Tx) {
  return { ministries: await ministries.load(tx), lineItems: await lineItems.load(tx) };
}

export const listMinistries = (db: Db, userId: string, options?: { activeOnly?: boolean }) =>
  list(ministries, db, userId, options);
export const createMinistry = (db: Db, userId: string, input: { name: string }) => create(ministries, db, userId, input);
export const renameMinistry = (db: Db, userId: string, id: string, name: string) =>
  rename(ministries, db, userId, id, name);
export const setMinistryActive = (db: Db, userId: string, id: string, active: boolean) =>
  setActive(ministries, db, userId, id, active);
export const deleteMinistry = (db: Db, userId: string, id: string) => remove(ministries, db, userId, id);

export const listLineItems = (db: Db, userId: string, options?: { activeOnly?: boolean }) =>
  list(lineItems, db, userId, options) as Promise<LineItem[]>;
export const createLineItem = (db: Db, userId: string, input: LineItemInput) =>
  create(lineItems, db, userId, input) as Promise<LineItem>;
export const updateLineItem = (_db: Db, _userId: string, _id: string, _input: LineItemInput): Promise<LineItem> =>
  Promise.reject(new Error('Pendiente.'));
export const renameLineItem = (db: Db, userId: string, id: string, name: string) =>
  rename(lineItems, db, userId, id, name);
export const setLineItemActive = (db: Db, userId: string, id: string, active: boolean) =>
  setActive(lineItems, db, userId, id, active);
export const deleteLineItem = (db: Db, userId: string, id: string) => remove(lineItems, db, userId, id);
