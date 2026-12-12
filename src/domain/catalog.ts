import type { Rejection } from './funds';
import type { LineItemKind } from './line-items';

export type CatalogNoun = 'ministerio' | 'rubro';

export type MinistryKind = 'REGULAR' | 'ADMINISTRATION' | 'PRAISE';

export type CatalogItem = {
  id: string;
  name: string;
  active: boolean;
  protected: boolean;
  kind?: MinistryKind | LineItemKind;
};

export type NewItem = { name: string; active: true };

export type NewItemResult = { ok: true; item: NewItem } | Rejection;
export type ItemChangeResult<T extends CatalogItem = CatalogItem> = { ok: true; before: T; after: T } | Rejection;

export const MAX_CATALOG_NAME_LENGTH = 60;

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

const sameName = (a: string, b: string) => a.toLocaleLowerCase('es') === b.toLocaleLowerCase('es');

function findItem<T extends CatalogItem>(items: readonly T[], id: string): T | null {
  return items.find((item) => item.id === id) ?? null;
}

function nameError(noun: CatalogNoun, items: readonly CatalogItem[], name: string, selfId?: string): string | null {
  if (!name) return noun === 'rubro' ? 'Escriba el nombre del rubro.' : `Falta el nombre del ${noun}.`;
  if (name.length > MAX_CATALOG_NAME_LENGTH) {
    return `El nombre del ${noun} debe tener como máximo ${MAX_CATALOG_NAME_LENGTH} caracteres.`;
  }
  const taken = items.find((item) => item.id !== selfId && sameName(item.name, name));
  return taken ? `Ya existe un ${noun} con el nombre «${taken.name}».` : null;
}

export function planNewItem(noun: CatalogNoun, items: readonly CatalogItem[], input: { name: string }): NewItemResult {
  const name = cleanName(input.name);
  const error = nameError(noun, items, name);
  if (error) return reject(error);
  return { ok: true, item: { name, active: true } };
}

export function planItemRename<T extends CatalogItem>(
  noun: CatalogNoun,
  items: readonly T[],
  id: string,
  newName: string,
): ItemChangeResult<T> {
  const item = findItem(items, id);
  if (!item) return reject(`El ${noun} no existe.`);
  const name = cleanName(newName);
  const error = nameError(noun, items, name, item.id);
  if (error) return reject(error);
  return { ok: true, before: item, after: { ...item, name } };
}

export function planItemActive<T extends CatalogItem>(
  noun: CatalogNoun,
  items: readonly T[],
  id: string,
  active: boolean,
): ItemChangeResult<T> {
  const item = findItem(items, id);
  if (!item) return reject(`El ${noun} no existe.`);
  if (!active && item.protected) return reject(`El ${noun} ${item.name} no se puede desactivar.`);
  return { ok: true, before: item, after: { ...item, active } };
}

export function planItemDeletion<T extends CatalogItem>(
  noun: CatalogNoun,
  items: readonly T[],
  id: string,
  usage: { movementCount: number; defaultOf?: readonly string[]; distributionCount?: number },
): { ok: true; item: T } | Rejection {
  const item = findItem(items, id);
  if (!item) return reject(`El ${noun} no existe.`);
  if (item.protected) return reject(`El ${noun} ${item.name} no se puede borrar.`);
  if (usage.movementCount > 0) {
    return reject(`El ${noun} «${item.name}» tiene movimientos: no se puede borrar, solo desactivar.`);
  }
  if (usage.distributionCount) return reject(`El ${noun} «${item.name}» está en un reparto: no se puede borrar, solo desactivar.`);
  if (usage.defaultOf?.length) {
    const lineItems = usage.defaultOf.map((name) => `«${name}»`).join(', ');
    return reject(`El ${noun} «${item.name}» es el ministerio por defecto de ${lineItems}: no se puede borrar, solo desactivar.`);
  }
  return { ok: true, item };
}
