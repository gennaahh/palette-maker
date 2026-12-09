// Progetti salvati in IndexedDB, salvataggio automatico, esportazione e importazione.
//
// I progetti (dati + immagine come Blob) stanno in IndexedDB (vedi db.js).
// In localStorage resta solo l'id dell'ultimo progetto aperto.
import { untrack } from 'svelte';
import { app, DEFAULT_NAME, newProjectId } from './state.svelte.js';
import { defaultAdj } from './color.js';
import { db } from './db.js';
import { imageFromBlob, imageFromStored, thumbFromStored, blobToDataUrl, dataUrlToBlob } from './imageio.js';
import { toast } from './toast.svelte.js';
import { presets, PRESET_FORMAT } from './presets.svelte.js';

const P = 'palette-maker:';
const CURRENT_KEY = P + 'current';

export const FORMAT = 'palette-maker';
const VERSION = 1;
const SAVE_DELAY = 400;

// ---------------------------------------------------------------------------
// validazione: tutto ciò che arriva da storage o da file importati passa di qui

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const isImageDataUrl = (v) => typeof v === 'string' && /^data:image\/(png|jpeg|webp|gif|avif);base64,/i.test(v);

export function sanitizeProject(d) {
  if (!d || typeof d !== 'object') return null;
  const areas = (Array.isArray(d.areas) ? d.areas : [])
    .filter((a) => a && isNum(a.id) && isNum(a.x) && isNum(a.y) && isNum(a.w) && isNum(a.h))
    .map((a) => ({ id: a.id, x: a.x, y: a.y, w: a.w, h: a.h, color: isHex(a.color) ? a.color : '#ff5d73' }));
  const picks = (Array.isArray(d.picks) ? d.picks : [])
    .filter((p) => p && isNum(p.id) && isHex(p.hex) && isNum(p.L) && isNum(p.a) && isNum(p.bb))
    .map((p) => ({
      id: p.id,
      key: typeof p.key === 'string' ? p.key : `x|${p.id}`,
      hex: p.hex,
      L: p.L,
      a: p.a,
      bb: p.bb,
      areaColor: isHex(p.areaColor) ? p.areaColor : '#888888',
    }));
  const adjRows = (Array.isArray(d.adjRows) ? d.adjRows : [])
    .filter((r) => r && isNum(r.id) && r.adj && typeof r.adj === 'object')
    .map((r) => {
      const adj = defaultAdj();
      for (const k in adj) if (isNum(r.adj[k])) adj[k] = r.adj[k];
      return { id: r.id, name: String(r.name ?? 'Variante').slice(0, 80), adj };
    });
  return {
    id: typeof d.id === 'string' && d.id ? d.id : newProjectId(),
    name: (typeof d.name === 'string' && d.name.trim() ? d.name : DEFAULT_NAME).slice(0, 120),
    createdAt: isNum(d.createdAt) ? d.createdAt : Date.now(),
    updatedAt: isNum(d.updatedAt) ? d.updatedAt : Date.now(),
    image: d.image && typeof d.image === 'object' ? { name: String(d.image.name ?? 'immagine') } : null,
    areas,
    rows: isNum(d.rows) ? Math.min(16, Math.max(1, Math.round(d.rows))) : 6,
    showAvg: typeof d.showAvg === 'boolean' ? d.showAvg : true,
    picks,
    adjRows,
    selectedRowId: adjRows.some((r) => r.id === d.selectedRowId) ? d.selectedRowId : null,
  };
}

// metadati mostrati nella barra laterale
const metaOf = (r) => ({ id: r.id, name: r.name, createdAt: r.createdAt, updatedAt: r.updatedAt, thumb: r.thumb, hexes: r.hexes, counts: r.counts });
const sortByDate = (list) => [...list].sort((a, b) => b.updatedAt - a.updatedAt);
const isQuota = (e) => e && (e.name === 'QuotaExceededError' || e.inner?.name === 'QuotaExceededError');

function lsGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function lsSet(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* ignora */
  }
}

class Projects {
  list = $state([]);
  open = $state(false); // barra laterale aperta
  selected = $state([]); // id selezionati per le azioni multiple
  usage = $state(0); // byte occupati (stima del browser)
  quota = $state(null); // byte disponibili per il sito (stima del browser), se nota
  storageFull = $state(false);
  available = $state(true); // false se IndexedDB non è utilizzabile
  loading = $state(false);

  #timer = null;
  #lastSaved = '';
  #queue = Promise.resolve(); // le scritture vanno in fila, una alla volta
  #persistAsked = false;

  /** Avvio: migra i vecchi dati, riapre l'ultimo progetto, attiva il salvataggio automatico. */
  async init() {
    try {
      await db.open();
      await this.#migrateFromLocalStorage();
      this.list = sortByDate((await db.allProjects()).map(metaOf));
    } catch {
      this.available = false;
      toast.show('Salvataggio non disponibile in questo browser: i progetti non verranno conservati', 6000);
    }
    const current = lsGet(CURRENT_KEY);
    if (current && this.list.some((m) => m.id === current)) {
      await this.openProject(current, { flush: false });
    } else {
      this.#lastSaved = this.#serialize();
    }
    this.#updateUsage();

    $effect.root(() => {
      $effect(() => {
        const s = this.#serialize();
        untrack(() => {
          if (s !== this.#lastSaved && !this.loading) this.#schedule();
        });
      });
    });
    const flush = () => this.flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
  }

  #serialize() {
    return JSON.stringify(app.snapshot());
  }

  #schedule() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), SAVE_DELAY);
  }

  #enqueue(fn) {
    const p = this.#queue.then(fn);
    this.#queue = p.catch(() => {});
    return p;
  }

  /** Salva il progetto corrente, se ha contenuto e se è cambiato. Risolve con true se tutto è salvato. */
  flush() {
    clearTimeout(this.#timer);
    this.#timer = null;
    return this.#enqueue(() => this.#saveCurrent());
  }

  async #saveCurrent() {
    if (this.loading || !this.available) return true;
    // un progetto vuoto non si salva, a meno che non esista già (è stato svuotato)
    if (!app.hasWork && !this.list.some((m) => m.id === app.projectId)) return true;
    const s = this.#serialize();
    const imageDirty = app.imageDirty;
    if (s === this.#lastSaved && !imageDirty) return true;
    const data = { ...JSON.parse(s), updatedAt: Date.now() };
    const image = imageDirty ? (app.image?.blob ?? null) : undefined;
    const ok = await this.#write(data, image, app.image?.thumb ?? null);
    if (ok) {
      if (imageDirty) app.imageDirty = false;
      this.#lastSaved = s;
      lsSet(CURRENT_KEY, data.id);
    }
    return ok;
  }

  /** Scrive un progetto. image: Blob = nuova immagine, null = nessuna immagine, undefined = invariata. */
  async #write(data, image, thumb) {
    const prev = this.list.find((m) => m.id === data.id);
    const record = {
      id: data.id,
      name: data.name,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
      thumb: image === undefined ? (prev?.thumb ?? thumb) : image ? thumb : null,
      hexes: data.picks.slice(0, 12).map((p) => p.hex),
      counts: { areas: data.areas.length, picks: data.picks.length, rows: data.adjRows.length },
      data,
    };
    try {
      await db.putProject(record, image);
    } catch (e) {
      if (isQuota(e)) {
        if (!this.storageFull) toast.show('Spazio del browser esaurito: esporta ed elimina qualche progetto', 5000);
        this.storageFull = true;
      } else {
        toast.show('Errore durante il salvataggio del progetto', 4000);
      }
      return false;
    }
    this.list = sortByDate([metaOf(record), ...this.list.filter((m) => m.id !== data.id)]);
    this.storageFull = false;
    this.#updateUsage();
    this.#askPersistence();
    return true;
  }

  // chiede al browser di non cancellare i dati quando lo spazio sul disco scarseggia
  #askPersistence() {
    if (this.#persistAsked) return;
    this.#persistAsked = true;
    navigator.storage?.persist?.().catch(() => {});
  }

  async #updateUsage() {
    try {
      const e = await navigator.storage?.estimate?.();
      if (e && isNum(e.usage)) {
        this.usage = e.usage;
        this.quota = isNum(e.quota) ? e.quota : null;
        return;
      }
    } catch {
      /* stima non disponibile */
    }
    // ripiego: somma delle dimensioni note
    this.quota = null;
    try {
      let bytes = 0;
      for (const r of await db.allProjects()) {
        bytes += JSON.stringify(r).length;
        bytes += (await db.getImage(r.id))?.size ?? 0;
      }
      this.usage = bytes;
    } catch {
      /* ignora */
    }
  }

  /** Legge un progetto completo dallo storage: { data, blob, thumb }. */
  async #readProject(id) {
    const record = await db.getProject(id);
    const data = sanitizeProject(record?.data);
    if (!data) return null;
    data.id = id;
    const blob = await db.getImage(id);
    return { data, blob: blob instanceof Blob ? blob : null, thumb: record.thumb ?? null };
  }

  /** Salva prima di lasciare il progetto; se non si può salvare chiede conferma. */
  async #leaveCurrent() {
    if (await this.flush()) return true;
    return confirm('Il progetto corrente non può essere salvato. Continuare perdendo le ultime modifiche?');
  }

  async openProject(id, { flush = true } = {}) {
    if (flush && !(await this.#leaveCurrent())) return;
    let p = null;
    try {
      p = await this.#readProject(id);
    } catch {
      /* gestito sotto */
    }
    if (!p) {
      toast.show('Impossibile aprire il progetto');
      return;
    }
    this.loading = true;
    try {
      let image = null;
      if (p.blob) {
        try {
          image = await imageFromStored(p.blob, p.data.image?.name, p.thumb);
        } catch {
          toast.show("L'immagine del progetto non è leggibile");
        }
      }
      app.loadProject(p.data, image);
      this.#lastSaved = this.#serialize();
      lsSet(CURRENT_KEY, id);
    } finally {
      this.loading = false;
    }
  }

  async newProject({ flush = true } = {}) {
    if (flush && !(await this.#leaveCurrent())) return;
    app.resetProject();
    this.#lastSaved = this.#serialize();
    lsSet(CURRENT_KEY, null);
  }

  rename(id, name) {
    name = name.trim() || DEFAULT_NAME;
    if (id === app.projectId) {
      app.projectName = name;
      return;
    }
    return this.#enqueue(async () => {
      const record = await db.getProject(id);
      if (!record) return;
      record.name = name;
      record.data = { ...record.data, name };
      await db.putProject(record, undefined);
      this.list = this.list.map((m) => (m.id === id ? { ...m, name } : m));
    });
  }

  remove(ids) {
    // il progetto aperto sta per sparire: niente salvataggi in sospeso
    if (ids.includes(app.projectId)) clearTimeout(this.#timer);
    return this.#enqueue(async () => {
      try {
        await db.deleteProjects(ids);
      } catch {
        toast.show("Errore durante l'eliminazione");
        return;
      }
      this.list = this.list.filter((m) => !ids.includes(m.id));
      this.selected = this.selected.filter((id) => !ids.includes(id));
      this.storageFull = false;
      this.#updateUsage();
      if (ids.includes(app.projectId)) {
        app.resetProject();
        this.#lastSaved = this.#serialize();
        lsSet(CURRENT_KEY, null);
      }
    });
  }

  // -------------------------------------------------------------------------
  // esportazione / importazione

  /** File JSON con i progetti indicati, immagini incluse come data URL. */
  async exportProjects(ids) {
    await this.flush();
    const projects = [];
    for (const id of ids) {
      const p = await this.#readProject(id).catch(() => null);
      if (!p) continue;
      const dataUrl = p.blob ? await blobToDataUrl(p.blob) : null;
      projects.push({ ...p.data, image: dataUrl ? { name: p.data.image?.name ?? 'immagine', dataUrl } : null });
    }
    if (!projects.length) return;
    const file = { format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), projects };
    const slug = (s) =>
      s
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase() || 'progetto';
    const date = new Date().toISOString().slice(0, 10);
    const name = projects.length === 1 ? `${slug(projects[0].name)}.json` : `palette-maker-${projects.length}-progetti-${date}.json`;
    const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.show(projects.length === 1 ? 'Progetto esportato' : `${projects.length} progetti esportati`);
  }

  /**
   * Importa file: JSON esportati da Palette Maker (uno o più progetti) e immagini
   * (ognuna diventa un nuovo progetto). Ogni progetto importato riceve un nuovo id.
   */
  async importFiles(files) {
    if (!this.available) {
      toast.show('Salvataggio non disponibile in questo browser');
      return 0;
    }
    await this.flush();
    let imported = 0, failed = 0, full = false, delegated = false;
    const add = async (data, blob, thumb) => {
      const ok = await this.#enqueue(() => this.#write({ ...data, id: newProjectId(), updatedAt: Date.now() + imported }, blob, thumb));
      if (ok) imported++;
      else {
        failed++;
        full ||= this.storageFull;
      }
    };
    for (const file of files) {
      if (full) {
        failed++;
        continue;
      }
      try {
        if (file.type.startsWith('image/')) {
          const img = await imageFromBlob(file, file.name);
          URL.revokeObjectURL(img.src);
          const data = sanitizeProject({ name: file.name.replace(/\.[^.]+$/, ''), image: { name: file.name } });
          await add(data, img.blob, img.thumb);
        } else if (/\.json$/i.test(file.name) || file.type === 'application/json') {
          const json = JSON.parse(await file.text());
          if (json?.format === PRESET_FORMAT) {
            // file di preset finito qui: lo gestisce l'importatore dei preset
            if (await presets.importFiles([file])) presets.open = true;
            delegated = true;
            continue;
          }
          const list = json?.format === FORMAT && Array.isArray(json.projects) ? json.projects : null;
          if (!list) {
            failed++;
            continue;
          }
          for (const raw of list) {
            const data = sanitizeProject(raw);
            if (!data) {
              failed++;
              continue;
            }
            let blob = null, thumb = null;
            if (isImageDataUrl(raw.image?.dataUrl)) {
              try {
                blob = await dataUrlToBlob(raw.image.dataUrl);
                thumb = await thumbFromStored(blob);
              } catch {
                failed++;
                continue;
              }
            } else data.image = null;
            await add(data, blob, thumb);
            if (full) break;
          }
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
    }
    if (delegated && !imported && !failed) return 0; // solo preset: avvisa già il loro importatore
    const parts = [];
    if (imported) parts.push(imported === 1 ? '1 progetto importato' : `${imported} progetti importati`);
    if (failed) {
      if (full) parts.push(`${failed} non importati: spazio esaurito`);
      else parts.push(failed === 1 ? '1 file non valido' : `${failed} file non validi`);
    }
    toast.show(parts.join(' · ') || 'Nessun progetto da importare', failed ? 5000 : 2200);
    return imported;
  }

  // -------------------------------------------------------------------------

  /**
   * Sposta in IndexedDB i progetti salvati in localStorage dalle versioni precedenti
   * (e le sole selezioni/righe della versione ancora prima). Le chiavi vecchie vengono
   * cancellate solo dopo che il progetto è stato scritto.
   */
  async #migrateFromLocalStorage() {
    let keys = [];
    try {
      keys = Object.keys(localStorage).filter((k) => k.startsWith(P));
    } catch {
      return;
    }
    const readJson = (k) => {
      try {
        return JSON.parse(lsGet(k));
      } catch {
        return null;
      }
    };
    const index = readJson(P + 'index');
    const thumbs = new Map((Array.isArray(index) ? index : []).map((m) => [m?.id, m?.thumb]));
    let failed = false;

    for (const key of keys.filter((k) => k.startsWith(P + 'project:'))) {
      const id = key.slice((P + 'project:').length);
      const data = sanitizeProject(readJson(key));
      if (!data) continue;
      data.id = id;
      const dataUrl = lsGet(P + 'image:' + id);
      let blob = null;
      if (isImageDataUrl(dataUrl)) blob = await dataUrlToBlob(dataUrl).catch(() => null);
      if (!blob) data.image = null;
      const thumb = blob ? (thumbs.get(id) ?? (await thumbFromStored(blob).catch(() => null))) : null;
      if (await this.#write(data, blob, thumb)) {
        lsSet(key, null);
        lsSet(P + 'image:' + id, null);
      } else failed = true;
    }

    const legacy = readJson(P + 'work');
    if (legacy) {
      const data = sanitizeProject({ ...legacy, name: 'Composizione salvata' });
      if (data && (data.picks.length || data.adjRows.length)) {
        if (await this.#write(data, null, null)) {
          lsSet(P + 'work', null);
          if (!lsGet(CURRENT_KEY)) lsSet(CURRENT_KEY, data.id);
        } else failed = true;
      } else lsSet(P + 'work', null);
    }

    // l'elenco vecchio non serve più quando tutti i progetti sono stati spostati
    if (!failed) lsSet(P + 'index', null);
  }
}

export const projects = new Projects();
