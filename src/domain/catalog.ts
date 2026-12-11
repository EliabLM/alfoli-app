/**
 * Rules for the ministries and line items catalogs (spec #1, stories 13, 14
 * and 18). Pure: no database or framework. Both catalogs follow the same
 * rules, so one module serves both; `noun` only changes the wording. The
 * treasury service loads the items of the church, asks these functions what
 * to change and saves the result.
 */

import type { Rejection } from './funds';

/** What the catalog holds, as the user calls it. */
export type CatalogNoun = 'ministerio' | 'rubro';

/**
 * ADMINISTRATION marks the ministry for what belongs to no ministry: it is
 * found by kind, never by name. PRAISE has no rules (issue 171); it stays
 * because the churches registered before still have a ministry of that kind.
 */
export type MinistryKind = 'REGULAR' | 'ADMINISTRATION' | 'PRAISE';

export type CatalogItem = {
  id: string;
  name: string;
  active: boolean;
  /** An item the church cannot do without (the ministry Administración). */
  protected: boolean;
  /** Only ministries have a kind. */
  kind?: MinistryKind;
};

export type NewItem = { name: string; active: true };

export type NewItemResult = { ok: true; item: NewItem } | Rejection;
/** A change to one item: the service saves `after` and logs both. */
export type ItemChangeResult = { ok: true; before: CatalogItem; after: CatalogItem } | Rejection;

export const MAX_CATALOG_NAME_LENGTH = 60;

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

const sameName = (a: string, b: string) => a.toLocaleLowerCase('es') === b.toLocaleLowerCase('es');

function findItem(items: readonly CatalogItem[], id: string): CatalogItem | null {
  return items.find((item) => item.id === id) ?? null;
}

/** Error for an item name, or null if it can be used. `selfId` is the item being renamed. */
function nameError(noun: CatalogNoun, items: readonly CatalogItem[], name: string, selfId?: string): string | null {
  if (!name) return `Falta el nombre del ${noun}.`;
  if (name.length > MAX_CATALOG_NAME_LENGTH) {
    return `El nombre del ${noun} debe tener como máximo ${MAX_CATALOG_NAME_LENGTH} caracteres.`;
  }
  // Inactive items keep their name: they still show in the ledger.
  const taken = items.find((item) => item.id !== selfId && sameName(item.name, name));
  return taken ? `Ya existe un ${noun} con el nombre «${taken.name}».` : null;
}

export function planNewItem(noun: CatalogNoun, items: readonly CatalogItem[], input: { name: string }): NewItemResult {
  const name = cleanName(input.name);
  const error = nameError(noun, items, name);
  if (error) return reject(error);
  return { ok: true, item: { name, active: true } };
}

export function planItemRename(
  noun: CatalogNoun,
  items: readonly CatalogItem[],
  id: string,
  newName: string,
): ItemChangeResult {
  const item = findItem(items, id);
  if (!item) return reject(`El ${noun} no existe.`);
  const name = cleanName(newName);
  const error = nameError(noun, items, name, item.id);
  if (error) return reject(error);
  return { ok: true, before: item, after: { ...item, name } };
}

export function planItemActive(
  noun: CatalogNoun,
  items: readonly CatalogItem[],
  id: string,
  active: boolean,
): ItemChangeResult {
  const item = findItem(items, id);
  if (!item) return reject(`El ${noun} no existe.`);
  if (!active && item.protected) return reject(`El ${noun} ${item.name} no se puede desactivar.`);
  return { ok: true, before: item, after: { ...item, active } };
}

/** A catalog item with movements is never deleted, only deactivated (story 18). */
export function planItemDeletion(
  noun: CatalogNoun,
  items: readonly CatalogItem[],
  id: string,
  /** `defaultOf`: the line items that have it as their default ministry. */
  usage: { movementCount: number; defaultOf?: readonly string[] },
): { ok: true; item: CatalogItem } | Rejection {
  const item = findItem(items, id);
  if (!item) return reject(`El ${noun} no existe.`);
  if (item.protected) return reject(`El ${noun} ${item.name} no se puede borrar.`);
  if (usage.movementCount > 0) {
    return reject(`El ${noun} «${item.name}» tiene movimientos: no se puede borrar, solo desactivar.`);
  }
  return { ok: true, item };
}
