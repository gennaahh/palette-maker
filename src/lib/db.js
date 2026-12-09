// Accesso minimo a IndexedDB, con promesse.
//
// Database "palette-maker":
//   projects  (keyPath "id")  { id, name, createdAt, updatedAt, thumb, hexes, counts, data }
//   images    chiave "idProgetto/idScheda"  Blob dell'immagine compressa di una scheda immagine
//             (le versioni precedenti usavano come chiave il solo id del progetto)

const DB_NAME = 'palette-maker';
const DB_VERSION = 1;

let dbPromise = null;

function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new Error('IndexedDB non disponibile'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('images')) db.createObjectStore('images');
    };
    req.onsuccess = () => {
      const db = req.result;
      // un'altra scheda aggiorna lo schema: chiudi per non bloccarla
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database bloccato da un\'altra scheda'));
  });
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

/**
 * Esegue fn(storeA, storeB, …) in una transazione e risolve con il suo risultato
 * quando la transazione è completata (cioè i dati sono davvero scritti).
 */
async function run(storeNames, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(storeNames, mode);
    let result;
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error('Transazione annullata'));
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

  /** Somma delle dimensioni di tutte le immagini salvate. */
  async imagesSize() {
    let req;
    await run(['images'], 'readonly', (s) => (req = s.getAll()));
    return (req.result ?? []).reduce((n, b) => n + (b?.size ?? 0), 0);
  },

  /**
   * Scrive record e immagini insieme. images: { idScheda: Blob (sostituisci) | null (rimuovi) };
   * le schede non elencate restano invariate.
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
      // l'immagine nel vecchio formato è stata riscritta con la chiave nuova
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
