// Minimal IndexedDB access, with promises.
//
// Database "palette-maker":
//   projects  (keyPath "id")  { id, name, createdAt, updatedAt, thumb, hexes, counts, data }
//   images    key "projectId/tabId"  Blob of the compressed image of an image tab
//             (earlier versions used just the project id as key)

const DB_NAME = 'palette-maker';
const DB_VERSION = 1;

let dbPromise = null;

function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new Error('IndexedDB not available'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('images')) db.createObjectStore('images');
    };
    req.onsuccess = () => {
      const db = req.result;
      // another browser tab is upgrading the schema: close so as not to block it
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database blocked by another tab'));
  });
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

/**
 * Runs fn(storeA, storeB, …) in a transaction and resolves with its result
 * once the transaction is complete (i.e. the data is really written).
 */
async function run(storeNames, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(storeNames, mode);
    let result;
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error('Transaction aborted'));
    try {
      result = fn(...storeNames.map((n) => t.objectStore(n)));
    } catch (e) {
      t.abort();
      reject(e);
    }
  });
}

export const db = {
  open: openDb,

  async allProjects() {
    let req;
    await run(['projects'], 'readonly', (s) => (req = s.getAll()));
    return req.result ?? [];
  },

  async getProject(id) {
    let req;
    await run(['projects'], 'readonly', (s) => (req = s.get(id)));
    return req.result ?? null;
  },

  async getImage(key) {
    let req;
    await run(['images'], 'readonly', (s) => (req = s.get(key)));
    return req.result ?? null;
  },

  /** Total size of all saved images. */
  async imagesSize() {
    let req;
    await run(['images'], 'readonly', (s) => (req = s.getAll()));
    return (req.result ?? []).reduce((n, b) => n + (b?.size ?? 0), 0);
  },

  /**
   * Writes the record and images together. images: { tabId: Blob (replace) | null (remove) };
   * tabs not listed stay unchanged.
   */
  putProject(record, images = {}) {
    return run(['projects', 'images'], 'readwrite', (projects, store) => {
      projects.put(record);
      const ids = Object.keys(images);
      for (const tid of ids) {
        const key = imageKey(record.id, tid);
        if (images[tid] instanceof Blob) store.put(images[tid], key);
        else store.delete(key);
      }
      // the old-format image has been rewritten under the new key
      if (ids.length) store.delete(record.id);
    });
  },

  deleteProjects(ids) {
    return run(['projects', 'images'], 'readwrite', (projects, images) => {
      for (const id of ids) {
        projects.delete(id);
        images.delete(id);
        images.delete(IDBKeyRange.bound(id + '/', id + '/\uffff'));
      }
    });
  },
};

export const imageKey = (projectId, tabId) => `${projectId}/${tabId}`;
