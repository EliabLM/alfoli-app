import type { Entry } from '@/domain/ledger';
import type { Unsent } from '@/domain/unsent';
import { copyDatabaseExists, request, UNSENT_STORE, withStore } from './saved-copy-store';

export type StoredUnsent = Unsent & { entry: Entry; errors?: string[] };

const inUnsent = <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => Promise<T>) => withStore(mode, work, UNSENT_STORE);

const listOf = async (store: IDBObjectStore, owner: string) => ((await request(store.get(owner))) as StoredUnsent[] | undefined) ?? [];

export async function readUnsent(owner: string): Promise<StoredUnsent[]> {
  if (!(await copyDatabaseExists())) return [];
  return inUnsent('readonly', (store) => listOf(store, owner));
}

export function changeUnsent(owner: string, change: (items: StoredUnsent[]) => StoredUnsent[]): Promise<StoredUnsent[]> {
  return inUnsent('readwrite', async (store) => {
    const items = change(await listOf(store, owner));
    if (items.length) store.put(items, owner);
    else store.delete(owner);
    return items;
  });
}

export async function anyUnsent(): Promise<boolean> {
  if (!(await copyDatabaseExists())) return false;
  return inUnsent('readonly', async (store) => (await request(store.count())) > 0);
}
