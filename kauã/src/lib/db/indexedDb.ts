export interface PersistedLibraryEntry {
  id: string;
  name: string;
  category: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  favorite: boolean;
  project: unknown;
}

const DB_NAME = "handverse";
const DB_VERSION = 1;
const STORE = "projects";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("Falha ao abrir o IndexedDB."));
    };
  });
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE, mode);
        const store = transaction.objectStore(STORE);
        const request = run(store);
        request.onsuccess = () => {
          resolve(request.result);
          transaction.oncomplete = () => db.close();
        };
        request.onerror = () => {
          reject(request.error ?? new Error("Falha na operacao de persistencia."));
          transaction.onabort = () => db.close();
        };
      })
  );
}

export async function saveProjectEntry(entry: PersistedLibraryEntry): Promise<void> {
  await tx("readwrite", (store) => store.put(entry));
}

export async function getAllProjectEntries(): Promise<PersistedLibraryEntry[]> {
  const entries = await tx<PersistedLibraryEntry[]>("readonly", (store) => store.getAll() as IDBRequest<PersistedLibraryEntry[]>);
  return entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function deleteProjectEntry(id: string): Promise<void> {
  await tx("readwrite", (store) => store.delete(id));
}

export async function getProjectEntry(id: string): Promise<PersistedLibraryEntry | undefined> {
  return tx<PersistedLibraryEntry | undefined>("readonly", (store) => store.get(id) as IDBRequest<PersistedLibraryEntry | undefined>);
}
