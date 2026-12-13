// v22 (SPEC v22 22c, I2): the reference images, kept in this browser's IndexedDB by project and level. Never in the house
// file: a save, an export or an import does not see them. Behind an interface, so tests pass a Map-backed fake.
import type { Placement } from './refImage'

export interface ImageRecord {
  blob: Blob
  width: number
  height: number
  placement: Placement
}

export interface ImageDb {
  get(key: string): Promise<ImageRecord | undefined>
  put(key: string, record: ImageRecord): Promise<void>
  delete(key: string): Promise<void>
  keys(): Promise<string[]>
}

const DB_NAME = 'house-builder-images'
const STORE = 'images'

let opened: Promise<IDBDatabase> | null = null

/** Opens the database once; a failed open is tried again on the next call. */
function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('IndexedDB is blocked'))
  })
  opened.catch(() => {
    opened = null
  })
  return opened
}

/** One request in its own transaction; resolves when the transaction completes. */
function run<T>(mode: IDBTransactionMode, make: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE, mode)
        const request = make(transaction.objectStore(STORE))
        transaction.oncomplete = () => resolve(request.result)
        transaction.onerror = () => reject(transaction.error)
        transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'))
      }),
  )
}

export const indexedImageDb: ImageDb = {
  get: (key) => run<ImageRecord | undefined>('readonly', (store) => store.get(key)),
  put: (key, record) => run('readwrite', (store) => store.put(record, key)).then(() => undefined),
  delete: (key) => run('readwrite', (store) => store.delete(key)).then(() => undefined),
  keys: () => run<IDBValidKey[]>('readonly', (store) => store.getAllKeys()).then((keys) => keys.map(String)),
}

/** A Map-backed database, for tests and nothing else. */
export function memoryImageDb(): ImageDb & { records: Map<string, ImageRecord> } {
  const records = new Map<string, ImageRecord>()
  return {
    records,
    get: async (key) => records.get(key),
    put: async (key, record) => {
      records.set(key, record)
    },
    delete: async (key) => {
      records.delete(key)
    },
    keys: async () => [...records.keys()],
  }
}

let current: ImageDb = indexedImageDb

/** The database the store uses. */
export const imageDb = (): ImageDb => current

/** Replaces the database, for tests. */
export function setImageDb(next: ImageDb): void {
  current = next
}

/**
 * Deletes every picture a project has: called when its house is deleted (save.ts deleteOne). Never throws: a picture
 * left behind is only a stray record, and the house is already gone.
 */
export async function forgetProjectImages(projectId: string): Promise<void> {
  try {
    const prefix = `${projectId}:`
    for (const key of await current.keys()) {
      if (key.startsWith(prefix)) await current.delete(key)
    }
  } catch {
    // Nothing more to do: the record stays until the browser's storage is cleared.
  }
}
