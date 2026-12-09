// Progetti salvati in localStorage, salvataggio automatico, esportazione e importazione.
//
// Chiavi:
//   palette-maker:index            elenco progetti (metadati + miniatura), per la barra laterale
//   palette-maker:current          id del progetto aperto
//   palette-maker:project:<id>     dati del progetto (aree, selezioni, righe…)
//   palette-maker:image:<id>       immagine del progetto come data URL compresso
import { untrack } from 'svelte';
import { app, DEFAULT_NAME, newProjectId } from './state.svelte.js';
import { defaultAdj } from './color.js';
import { imageFromBlob, imageFromDataUrl } from './imageio.js';
import { toast } from './toast.svelte.js';

const P = 'palette-maker:';
const K = {
  index: P + 'index',
  current: P + 'current',
  project: (id) => P + 'project:' + id,
  image: (id) => P + 'image:' + id,
  legacyWork: P + 'work',
};

export const FORMAT = 'palette-maker';
const VERSION = 1;
const SAVE_DELAY = 400;
// stima prudente della quota di localStorage (i browser danno circa 5 milioni di caratteri)
export const QUOTA_BYTES = 5 * 1024 * 1024;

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

// ---------------------------------------------------------------------------
// accesso allo storage

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readJson(key) {
  try {
    return JSON.parse(read(key));
  } catch {
    return null;
  }
}

const isQuota = (e) => e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);

function loadIndex() {
  const list = readJson(K.index);
  if (!Array.isArray(list)) return [];
  return list.filter((m) => m && typeof m.id === 'string' && read(K.project(m.id)) != null);
}

const sortByDate = (list) => [...list].sort((a, b) => b.updatedAt - a.updatedAt);

class Projects {
  list = $state(sortByDate(loadIndex()));
  open = $state(false); // barra laterale aperta
  selected = $state([]); // id selezionati per le azioni multiple
  usage = $state(0); // byte stimati occupati
  storageFull = $state(false);
  loading = $state(false);

  #timer = null;
  #lastSaved = '';

  /** Avvio: migra i vecchi dati, riapre l'ultimo progetto, attiva il salvataggio automatico. */
  async init() {
    this.#migrateLegacy();
    const current = read(K.current);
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

  /** Salva subito il progetto corrente, se ha contenuto e se è cambiato. */
  flush() {
    clearTimeout(this.#timer);
    this.#timer = null;
    if (this.loading) return true;
    // un progetto vuoto non si salva, a meno che non esista già (è stato svuotato)
    if (!app.hasWork && !this.list.some((m) => m.id === app.projectId)) return true;
    const s = this.#serialize();
    if (s === this.#lastSaved && !app.imageDirty) return true;
    const data = { ...JSON.parse(s), updatedAt: Date.now() };
    const ok = this.#write(data, app.imageDirty ? app.image?.dataUrl ?? null : undefined, app.image?.thumb ?? null);
    if (ok) {
      app.imageDirty = false;
      this.#lastSaved = s;
      try {
        localStorage.setItem(K.current, data.id);
      } catch {
        /* ignora */
      }
    }
    return ok;
  }

  /**
   * Scrive un progetto. dataUrl: stringa = nuova immagine, null = nessuna immagine,
   * undefined = immagine invariata.
   */
  #write(data, dataUrl, thumb) {
    try {
      if (dataUrl) localStorage.setItem(K.image(data.id), dataUrl);
      else if (dataUrl === null) localStorage.removeItem(K.image(data.id));
      localStorage.setItem(K.project(data.id), JSON.stringify(data));
      const prev = this.list.find((m) => m.id === data.id);
      const meta = {
        id: data.id,
        name: data.name,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        thumb: dataUrl === undefined ? (prev?.thumb ?? thumb) : thumb,
        hexes: data.picks.slice(0, 12).map((p) => p.hex),
        counts: { areas: data.areas.length, picks: data.picks.length, rows: data.adjRows.length },
      };
      const list = sortByDate([meta, ...this.list.filter((m) => m.id !== data.id)]);
      localStorage.setItem(K.index, JSON.stringify(list));
      this.list = list;
      this.storageFull = false;
      this.#updateUsage();
      return true;
    } catch (e) {
      if (isQuota(e)) {
        if (!this.storageFull) toast.show('Spazio del browser esaurito: esporta ed elimina qualche progetto', 5000);
        this.storageFull = true;
      }
      return false;
    }
  }

  #updateUsage() {
    let bytes = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k.startsWith(P)) bytes += (k.length + (localStorage.getItem(k)?.length ?? 0)) * 2;
      }
    } catch {
      /* ignora */
    }
    this.usage = bytes;
  }

  /** Legge un progetto completo dallo storage: { data, dataUrl, thumb }. */
  #readProject(id) {
    const data = sanitizeProject(readJson(K.project(id)));
    if (!data) return null;
    data.id = id;
    const dataUrl = read(K.image(id));
    return { data, dataUrl: isImageDataUrl(dataUrl) ? dataUrl : null, thumb: this.list.find((m) => m.id === id)?.thumb ?? null };
  }

  /** Salva prima di lasciare il progetto; se lo spazio è esaurito chiede conferma. */
  #leaveCurrent() {
    if (this.flush()) return true;
    return confirm('Il progetto corrente non può essere salvato perché lo spazio del browser è esaurito. Continuare perdendo le ultime modifiche?');
  }

  async openProject(id, { flush = true } = {}) {
    if (flush && !this.#leaveCurrent()) return;
    const p = this.#readProject(id);
    if (!p) {
      toast.show('Impossibile aprire il progetto');
      return;
    }
    this.loading = true;
    try {
      let image = null;
      if (p.dataUrl) {
        try {
          image = await imageFromDataUrl(p.dataUrl, p.data.image?.name, p.thumb);
        } catch {
          toast.show("L'immagine del progetto non è leggibile");
        }
      }
      app.loadProject(p.data, image);
      this.#lastSaved = this.#serialize();
      localStorage.setItem(K.current, id);
    } finally {
      this.loading = false;
    }
  }

  newProject({ flush = true } = {}) {
    if (flush && !this.#leaveCurrent()) return;
    app.resetProject();
    this.#lastSaved = this.#serialize();
    try {
      localStorage.removeItem(K.current);
    } catch {
      /* ignora */
    }
  }

  rename(id, name) {
    name = name.trim() || DEFAULT_NAME;
    if (id === app.projectId) {
      app.projectName = name;
      return;
    }
    const p = this.#readProject(id);
    if (p) this.#write({ ...p.data, name, updatedAt: p.data.updatedAt }, undefined, p.thumb);
  }

  remove(ids) {
    // il progetto aperto sta per sparire: niente salvataggi in sospeso
    if (ids.includes(app.projectId)) clearTimeout(this.#timer);
    for (const id of ids) {
      try {
        localStorage.removeItem(K.project(id));
        localStorage.removeItem(K.image(id));
      } catch {
        /* ignora */
      }
    }
    this.list = this.list.filter((m) => !ids.includes(m.id));
    this.selected = this.selected.filter((id) => !ids.includes(id));
    try {
      localStorage.setItem(K.index, JSON.stringify(this.list));
    } catch {
      /* ignora */
    }
    this.storageFull = false;
    this.#updateUsage();
    if (ids.includes(app.projectId)) this.newProject({ flush: false });
  }

  // -------------------------------------------------------------------------
  // esportazione / importazione

  /** File JSON con i progetti indicati, immagini incluse. */
  exportProjects(ids) {
    this.flush();
    const projects = [];
    for (const id of ids) {
      const p = this.#readProject(id);
      if (!p) continue;
      projects.push({ ...p.data, image: p.dataUrl ? { name: p.data.image?.name ?? 'immagine', dataUrl: p.dataUrl } : null });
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
    this.flush();
    let imported = 0, failed = 0, full = false;
    const add = (data, dataUrl, thumb) => {
      const now = Date.now();
      const ok = this.#write({ ...data, id: newProjectId(), updatedAt: now + imported }, dataUrl, thumb);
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
          add(data, img.dataUrl, img.thumb);
        } else if (/\.json$/i.test(file.name) || file.type === 'application/json') {
          const json = JSON.parse(await file.text());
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
            const dataUrl = isImageDataUrl(raw.image?.dataUrl) ? raw.image.dataUrl : null;
            let thumb = null;
            if (dataUrl) {
              try {
                const img = await imageFromDataUrl(dataUrl, data.image?.name);
                URL.revokeObjectURL(img.src);
                thumb = img.thumb;
              } catch {
                failed++;
                continue;
              }
            }
            if (!dataUrl) data.image = null;
            add(data, dataUrl, thumb);
            if (full) break;
          }
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
    }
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

  /** Converte i dati della versione precedente (solo selezioni e righe) in un progetto. */
  #migrateLegacy() {
    const old = readJson(K.legacyWork);
    if (!old) return;
    const data = sanitizeProject({ ...old, name: 'Composizione salvata' });
    if (data && (data.picks.length || data.adjRows.length)) {
      if (this.#write(data, null, null)) localStorage.setItem(K.current, data.id);
    }
    try {
      localStorage.removeItem(K.legacyWork);
    } catch {
      /* ignora */
    }
  }
}

export const projects = new Projects();
