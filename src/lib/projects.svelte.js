// Projects saved in IndexedDB, autosave, export and import.
//
// Projects (data + image as Blob) live in IndexedDB (see db.js).
// Only the id of the last open project stays in localStorage.
import { untrack } from 'svelte';
import { app, DEFAULT_NAME, newProjectId, maxId, emptyProject } from './state.svelte.js';
import { defaultAdj } from './color.js';
import { db, imageKey } from './db.js';
import { imageFromBlob, imageFromStored, thumbFromStored, blobToDataUrl, dataUrlToBlob } from './imageio.js';
import { toast } from './toast.svelte.js';
import { presets, PRESET_FORMAT } from './presets.svelte.js';

const P = 'palette-maker:';
const CURRENT_KEY = P + 'current';

export const FORMAT = 'palette-maker';
const VERSION = 2;
const SAVE_DELAY = 400;

// ---------------------------------------------------------------------------
// validation: everything coming from storage or imported files goes through here

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const isImageDataUrl = (v) => typeof v === 'string' && /^data:image\/(png|jpeg|webp|gif|avif);base64,/i.test(v);

const str = (v, fallback, max = 80) => (typeof v === 'string' && v.trim() ? v.trim() : fallback).slice(0, max);

function sanitizeAreas(list) {
  return (Array.isArray(list) ? list : [])
    .filter((a) => a && isNum(a.id) && isNum(a.x) && isNum(a.y) && isNum(a.w) && isNum(a.h))
    .map((a) => ({ id: a.id, x: a.x, y: a.y, w: a.w, h: a.h, color: isHex(a.color) ? a.color : '#ff5d73' }));
}

function sanitizePicks(list) {
  return (Array.isArray(list) ? list : [])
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
}

function sanitizeAdjRows(list) {
  return (Array.isArray(list) ? list : [])
    .filter((r) => r && isNum(r.id) && r.adj && typeof r.adj === 'object')
    .map((r) => {
      const adj = defaultAdj();
      for (const k in adj) if (isNum(r.adj[k])) adj[k] = r.adj[k];
      return { id: r.id, name: str(r.name, 'Variant'), adj };
    });
}

function sanitizeBases(list) {
  return (Array.isArray(list) ? list : []).filter((b) => b && isNum(b.id) && isHex(b.hex)).map((b) => ({ id: b.id, hex: b.hex.toLowerCase() }));
}

const sanitizeRowsCount = (v) => (isNum(v) ? Math.min(16, Math.max(1, Math.round(v))) : 6);
const imageMeta = (v) => (v && typeof v === 'object' ? { name: String(v.name ?? 'image').slice(0, 200) } : null);
const uniqueById = (list) => {
  const seen = new Set();
  return list.filter((x) => !seen.has(x.id) && seen.add(x.id));
};

/**
 * Validates a project and brings it to the tabbed format (v2).
 * A v1 project (a single image, areas and composition) becomes one tab per kind:
 * in that case `legacyImage` is the id of the image tab that receives the old image.
 */
export function sanitizeProject(d) {
  if (!d || typeof d !== 'object') return null;
  const base = {
    id: typeof d.id === 'string' && d.id ? d.id : newProjectId(),
    name: str(d.name, DEFAULT_NAME, 120),
    createdAt: isNum(d.createdAt) ? d.createdAt : Date.now(),
    updatedAt: isNum(d.updatedAt) ? d.updatedAt : Date.now(),
  };

  if (!Array.isArray(d.images)) {
    // v1 format
    const areas = sanitizeAreas(d.areas);
    const picks = sanitizePicks(d.picks);
    const adjRows = sanitizeAdjRows(d.adjRows);
    const image = imageMeta(d.image);
    let next = Math.max(0, ...areas.map((a) => a.id), ...picks.map((p) => p.id), ...adjRows.map((r) => r.id)) + 1;
    const imgId = next++, palId = next++, compId = next++;
    return {
      ...base,
      images: [{ id: imgId, name: image ? str(image.name.replace(/\.[^.]+$/, ''), 'Image 1') : 'Image 1', palette: palId, image }],
      palettes: [{ id: palId, name: 'Palette 1', imageId: imgId, areas, rows: sanitizeRowsCount(d.rows), showAvg: d.showAvg !== false }],
      compositions: [
        {
          id: compId,
          name: 'Composition 1',
          picks,
          adjRows,
          selectedRowId: adjRows.some((r) => r.id === d.selectedRowId) ? d.selectedRowId : null,
        },
      ],
      active: { image: imgId, palette: palId, composition: compId },
      legacyImage: imgId,
    };
  }

  // v2 format
  const images = uniqueById(
    d.images
      .filter((t) => t && isNum(t.id))
      .map((t) => ({ id: t.id, name: str(t.name, 'Image'), palette: isNum(t.palette) ? t.palette : null, image: imageMeta(t.image) }))
  );
  const imageIds = new Set(images.map((t) => t.id));
  const palettes = uniqueById(
    (Array.isArray(d.palettes) ? d.palettes : [])
      // an image's palette, or a free one (imageId null, with its base colors)
      .filter((p) => p && isNum(p.id) && (imageIds.has(p.imageId) || (p.imageId == null && Array.isArray(p.bases))))
      .map((p) => {
        const free = p.imageId == null;
        return {
          id: p.id,
          name: str(p.name, 'Palette'),
          imageId: free ? null : p.imageId,
          areas: free ? [] : sanitizeAreas(p.areas),
          ...(free ? { bases: sanitizeBases(p.bases) } : {}),
          rows: sanitizeRowsCount(p.rows),
          showAvg: p.showAvg !== false,
        };
      })
  );
  const compositions = uniqueById(
    (Array.isArray(d.compositions) ? d.compositions : [])
      .filter((c) => c && isNum(c.id))
      .map((c) => {
        const adjRows = sanitizeAdjRows(c.adjRows);
        return {
          id: c.id,
          name: str(c.name, 'Composition'),
          picks: sanitizePicks(c.picks),
          adjRows,
          selectedRowId: adjRows.some((r) => r.id === c.selectedRowId) ? c.selectedRowId : null,
        };
      })
  );
  const out = { ...base, images, palettes, compositions };
  // fill in what's missing: at least one tab per kind, one palette per image
  const empty = emptyProject();
  let next = maxId(out) + 1;
  if (!images.length) images.push({ ...empty.images[0], id: next++ });
  for (const t of images) {
    if (!palettes.some((p) => p.imageId === t.id)) palettes.push({ ...empty.palettes[0], id: next++, name: `Palette ${palettes.length + 1}`, imageId: t.id });
  }
  if (!compositions.length) compositions.push({ ...empty.compositions[0], id: next++ });
  const a = d.active && typeof d.active === 'object' ? d.active : {};
  const img = images.find((t) => t.id === a.image) ?? images[0];
  const pal =
    palettes.find((p) => p.id === a.palette && (p.imageId === img.id || p.imageId == null)) ?? palettes.find((p) => p.imageId === img.id);
  out.active = {
    image: img.id,
    palette: pal.id,
    composition: (compositions.find((c) => c.id === a.composition) ?? compositions[0]).id,
  };
  return out;
}

// metadata shown in the sidebar
const metaOf = (r) => ({ id: r.id, name: r.name, createdAt: r.createdAt, updatedAt: r.updatedAt, thumb: r.thumb, hexes: r.hexes, counts: r.counts });
const allPicks = (data) => data.compositions.flatMap((c) => c.picks);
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
    /* ignore */
  }
}

class Projects {
  list = $state([]);
  open = $state(false); // sidebar open
  selected = $state([]); // ids selected for bulk actions
  usage = $state(0); // bytes used (browser estimate)
  quota = $state(null); // bytes available to the site (browser estimate), if known
  storageFull = $state(false);
  available = $state(true); // false if IndexedDB is unusable
  loading = $state(false);

  #timer = null;
  #lastSaved = '';
  #queue = Promise.resolve(); // writes are queued, one at a time
  #persistAsked = false;

  /** Startup: migrates old data, reopens the last project, enables autosave. */
  async init() {
    try {
      await db.open();
      await this.#migrateFromLocalStorage();
      this.list = sortByDate((await db.allProjects()).map(metaOf));
    } catch {
      this.available = false;
      toast.show('Saving is not available in this browser: projects will not be kept', 6000);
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

  /** Saves the current project, if it has content and has changed. Resolves to true if everything is saved. */
  flush() {
    clearTimeout(this.#timer);
    this.#timer = null;
    return this.#enqueue(() => this.#saveCurrent());
  }

  async #saveCurrent() {
    if (this.loading || !this.available) return true;
    // an empty project is not saved, unless it already exists (it was emptied)
    if (!app.hasWork && !this.list.some((m) => m.id === app.projectId)) return true;
    const s = this.#serialize();
    const dirty = [...app.dirtyImages];
    if (s === this.#lastSaved && !dirty.length) return true;
    const data = { ...JSON.parse(s), updatedAt: Date.now() };
    const images = {};
    for (const id of dirty) images[id] = app.imgs[id]?.blob ?? null;
    const first = app.images.map((t) => app.imgs[t.id]).find(Boolean);
    const ok = await this.#write(data, images, first?.thumb ?? null);
    if (ok) {
      for (const id of dirty) app.dirtyImages.delete(id);
      this.#lastSaved = s;
      lsSet(CURRENT_KEY, data.id);
    }
    return ok;
  }

  /**
   * Writes a project (v2 format). images: { tabId: Blob | null } for the changed
   * images; thumb: thumbnail shown in the list (the project's first image).
   */
  async #write(data, images, thumb) {
    delete data.legacyImage;
    const picks = allPicks(data);
    const record = {
      id: data.id,
      name: data.name,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
      thumb,
      // sidebar preview: the selected colors, otherwise those of the free palettes
      hexes: (picks.length ? picks.map((p) => p.hex) : data.palettes.flatMap((p) => (p.bases ?? []).map((b) => b.hex))).slice(0, 12),
      counts: {
        images: data.images.filter((t) => t.image).length,
        palettes: data.palettes.length,
        compositions: data.compositions.length,
        areas: data.palettes.reduce((n, p) => n + p.areas.length, 0),
        picks: picks.length,
      },
      data,
    };
    try {
      await db.putProject(record, images);
    } catch (e) {
      if (isQuota(e)) {
        if (!this.storageFull) toast.show('Browser storage is full: export and delete some projects', 5000);
        this.storageFull = true;
      } else {
        toast.show('Error while saving the project', 4000);
      }
      return false;
    }
    this.list = sortByDate([metaOf(record), ...this.list.filter((m) => m.id !== data.id)]);
    this.storageFull = false;
    this.#updateUsage();
    this.#askPersistence();
    return true;
  }

  // asks the browser not to evict data when disk space runs low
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
      /* estimate unavailable */
    }
    // fallback: sum of known sizes
    this.quota = null;
    try {
      let bytes = await db.imagesSize();
      for (const r of await db.allProjects()) bytes += JSON.stringify(r).length;
      this.usage = bytes;
    } catch {
      /* ignore */
    }
  }

  /**
   * Reads a full project from storage: { data, blobs: { tabId: Blob }, thumb, dirty }.
   * dirty: tabs whose image is still stored in the old format and must be rewritten.
   */
  async #readProject(id) {
    const record = await db.getProject(id);
    const data = sanitizeProject(record?.data);
    if (!data) return null;
    data.id = id;
    const blobs = {}, dirty = [];
    for (const t of data.images) {
      if (!t.image) continue;
      let blob = await db.getImage(imageKey(id, t.id));
      if (!(blob instanceof Blob) && t.id === data.legacyImage) {
        blob = await db.getImage(id);
        if (blob instanceof Blob) dirty.push(t.id);
      }
      if (blob instanceof Blob) blobs[t.id] = blob;
      else t.image = null;
    }
    delete data.legacyImage;
    return { data, blobs, thumb: record.thumb ?? null, dirty };
  }

  /** Saves before leaving the project; asks for confirmation if it cannot be saved. */
  async #leaveCurrent() {
    if (await this.flush()) return true;
    return confirm('The current project cannot be saved. Continue and lose the latest changes?');
  }

  async openProject(id, { flush = true } = {}) {
    if (flush && !(await this.#leaveCurrent())) return;
    let p = null;
    try {
      p = await this.#readProject(id);
    } catch {
      /* handled below */
    }
    if (!p) {
      toast.show('Unable to open the project');
      return;
    }
    this.loading = true;
    try {
      const imgs = {};
      let bad = 0, first = true;
      for (const t of p.data.images) {
        const blob = p.blobs[t.id];
        if (!blob) continue;
        try {
          // the saved thumbnail is the first image's
          imgs[t.id] = await imageFromStored(blob, t.image?.name, first ? p.thumb : null);
          first = false;
        } catch {
          bad++;
        }
      }
      if (bad) toast.show(bad === 1 ? 'One of the project images is unreadable' : `${bad} project images are unreadable`);
      app.loadProject(p.data, imgs, p.dirty);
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
    // the open project is about to disappear: no pending saves
    if (ids.includes(app.projectId)) clearTimeout(this.#timer);
    return this.#enqueue(async () => {
      try {
        await db.deleteProjects(ids);
      } catch {
        toast.show('Error while deleting');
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
  // export / import

  /** JSON file with the given projects, images included as data URLs. */
  async exportProjects(ids) {
    await this.flush();
    const projects = [];
    for (const id of ids) {
      const p = await this.#readProject(id).catch(() => null);
      if (!p) continue;
      const images = [];
      for (const t of p.data.images) {
        const blob = p.blobs[t.id];
        images.push({ ...t, image: blob ? { name: t.image?.name ?? 'image', dataUrl: await blobToDataUrl(blob) } : null });
      }
      projects.push({ ...p.data, images });
    }
    if (!projects.length) return;
    const file = { format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), projects };
    const slug = (s) =>
      s
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase() || 'project';
    const date = new Date().toISOString().slice(0, 10);
    const name = projects.length === 1 ? `${slug(projects[0].name)}.json` : `palette-maker-${projects.length}-projects-${date}.json`;
    const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.show(projects.length === 1 ? 'Project exported' : `${projects.length} projects exported`);
  }

  /**
   * Imports files: JSON exported by Palette Maker (one or more projects) and images
   * (each becomes a new project). Every imported project gets a new id.
   */
  async importFiles(files) {
    if (!this.available) {
      toast.show('Saving is not available in this browser');
      return 0;
    }
    await this.flush();
    let imported = 0, failed = 0, full = false, delegated = false;
    const add = async (data, blobs, thumb) => {
      const ok = await this.#enqueue(() => this.#write({ ...data, id: newProjectId(), updatedAt: Date.now() + imported }, blobs, thumb));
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
          await add(data, { [data.images[0].id]: img.blob }, img.thumb);
        } else if (/\.json$/i.test(file.name) || file.type === 'application/json') {
          const json = JSON.parse(await file.text());
          if (json?.format === PRESET_FORMAT) {
            // a preset file ended up here: the preset importer handles it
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
            // embedded images: one per tab (v2) or a single one per project (v1)
            const urls = Array.isArray(raw.images)
              ? new Map(raw.images.map((t) => [t?.id, t?.image?.dataUrl]))
              : new Map([[data.legacyImage, raw.image?.dataUrl]]);
            const blobs = {};
            let thumb = null, broken = false;
            for (const t of data.images) {
              const url = urls.get(t.id);
              if (!isImageDataUrl(url)) {
                t.image = null;
                continue;
              }
              try {
                blobs[t.id] = await dataUrlToBlob(url);
                thumb ??= await thumbFromStored(blobs[t.id]);
              } catch {
                broken = true;
              }
            }
            if (broken) {
              failed++;
              continue;
            }
            await add(data, blobs, thumb);
            if (full) break;
          }
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
    }
    if (delegated && !imported && !failed) return 0; // presets only: their importer already notifies
    const parts = [];
    if (imported) parts.push(imported === 1 ? '1 project imported' : `${imported} projects imported`);
    if (failed) {
      if (full) parts.push(`${failed} not imported: storage full`);
      else parts.push(failed === 1 ? '1 invalid file' : `${failed} invalid files`);
    }
    toast.show(parts.join(' · ') || 'No projects to import', failed ? 5000 : 2200);
    return imported;
  }

  // -------------------------------------------------------------------------

  /**
   * Moves projects saved in localStorage by earlier versions into IndexedDB
   * (and the bare selections/rows of the version before that). Old keys are
   * deleted only after the project has been written.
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
      if (!blob) data.images[0].image = null;
      const thumb = blob ? (thumbs.get(id) ?? (await thumbFromStored(blob).catch(() => null))) : null;
      if (await this.#write(data, blob ? { [data.images[0].id]: blob } : {}, thumb)) {
        lsSet(key, null);
        lsSet(P + 'image:' + id, null);
      } else failed = true;
    }

    const legacy = readJson(P + 'work');
    if (legacy) {
      const data = sanitizeProject({ ...legacy, name: 'Saved composition' });
      const c = data?.compositions[0];
      if (c && (c.picks.length || c.adjRows.length)) {
        if (await this.#write(data, {}, null)) {
          lsSet(P + 'work', null);
          if (!lsGet(CURRENT_KEY)) lsSet(CURRENT_KEY, data.id);
        } else failed = true;
      } else lsSet(P + 'work', null);
    }

    // the old index is no longer needed once all projects have been moved
    if (!failed) lsSet(P + 'index', null);
  }
}

export const projects = new Projects();
