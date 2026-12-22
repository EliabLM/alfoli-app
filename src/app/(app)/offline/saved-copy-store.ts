import type { Home } from '@/domain/home';
import type { Member } from '@/domain/members';
import type { Fund } from '@/domain/funds';
import type { FundLedgerCopy, LedgerCopy } from '@/domain/saved-copy';
import type { ClosedBook } from '../conciliacion/closed-items';
import type { Minutes } from '@/server/treasury';
import type { Meeting } from '../conciliacion/load-meeting';
import type { LedgerBook } from '../libro/load-book';
import type { FundOption } from '../libro/entry-form';
import type { NavItem, Role } from '../navigation';

export const COPY_DATABASE = 'alfoli-copia';

const STORE = 'copias';

export const UNSENT_STORE = 'sin-enviar';

const CURRENT = 'actual';

export const COPY_SCHEMA = 2;

let leaving = false;

type Option = { id: string; name: string };

export type SavedSession = { churchName: string; user: { name: string; email: string }; role: Role; tabs: NavItem[]; more: NavItem[]; appVersion?: string };

export type SavedHome = { savedAt: Date; home: Home; canWrite: boolean };

export type SavedLedger = {
  savedAt: Date;
  book: LedgerCopy & Pick<LedgerBook, 'overdrawnAccounts' | 'accounts' | 'titheTotals'>;
  lastReconciliation: string;
  canWrite: boolean;
  funds: FundOption[];
  ministries: Option[];
  lineItems: Option[];
  members: Member[];
  incomeDate: string;
  downloadable: boolean;
};

export type SavedFund = { savedAt: Date; fund: Pick<Fund, 'id' | 'name' | 'active' | 'kind'>; copy: FundLedgerCopy; canWrite: boolean };

export type SavedMeeting = { savedAt: Date; meeting: Meeting; canWrite: boolean };

export type SavedMinutes = { savedAt: Date; minutes: Minutes };

export type SavedCopy = {
  schema: number;
  owner: string;
  session?: SavedSession;
  home?: SavedHome;
  ledger?: SavedLedger;
  funds?: Record<string, SavedFund>;
  meeting?: SavedMeeting;
  closed?: ClosedBook;
  minutes?: SavedMinutes;
};

export function request<T>(operation: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result);
    operation.onerror = () => reject(operation.error);
  });
}

function openCopies(): Promise<IDBDatabase> {
  const opening = indexedDB.open(COPY_DATABASE, COPY_SCHEMA);
  opening.onupgradeneeded = () => {
    const db = opening.result;
    if (db.objectStoreNames.contains(STORE)) db.deleteObjectStore(STORE);
    db.createObjectStore(STORE);
    if (!db.objectStoreNames.contains(UNSENT_STORE)) db.createObjectStore(UNSENT_STORE);
  };
  return request(opening);
}

export async function copyDatabaseExists(): Promise<boolean> {
  if (typeof indexedDB.databases !== 'function') return true;
  return (await indexedDB.databases()).some(({ name }) => name === COPY_DATABASE);
}

export async function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => Promise<T>, name = STORE): Promise<T> {
  const db = await openCopies();
  try {
    const transaction = db.transaction(name, mode);
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    const result = await work(transaction.objectStore(name));
    await done;
    return result;
  } finally {
    db.close();
  }
}

export async function readSavedCopy(): Promise<SavedCopy | null> {
  if (!(await copyDatabaseExists())) return null;
  return withStore('readonly', async (store) => {
    const current = (await request(store.get(CURRENT))) as string | undefined;
    const copy = current ? ((await request(store.get(current))) as SavedCopy | undefined) : undefined;
    return copy?.schema === COPY_SCHEMA ? copy : null;
  });
}

export async function updateSavedCopy(owner: string, change: (copy: SavedCopy) => SavedCopy): Promise<void> {
  if (leaving) return;
  return withStore('readwrite', async (store) => {
    const keys = (await request(store.getAllKeys())).map(String);
    for (const key of keys) if (key !== owner && key !== CURRENT) store.delete(key);
    const saved = (await request(store.get(owner))) as SavedCopy | undefined;
    const base: SavedCopy = saved?.schema === COPY_SCHEMA ? saved : { schema: COPY_SCHEMA, owner };
    store.put(change(base), owner);
    store.put(owner, CURRENT);
  });
}

export async function clearSavedCopy(): Promise<void> {
  if (!(await copyDatabaseExists())) return;
  await request(indexedDB.deleteDatabase(COPY_DATABASE));
}

export async function clearCopies(): Promise<void> {
  if (!(await copyDatabaseExists())) return;
  await withStore('readwrite', async (store) => {
    store.clear();
  });
}

export async function leaveSavedCopy(owner?: string): Promise<void> {
  leaving = true;
  if (!(await copyDatabaseExists())) return;
  await clearCopies();
  if (owner) await withStore('readwrite', async (store) => void store.delete(owner), UNSENT_STORE);
  const left = await withStore('readonly', (store) => request(store.count()), UNSENT_STORE);
  if (left === 0) await clearSavedCopy();
}
