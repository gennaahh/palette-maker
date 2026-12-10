// Shared app state.
import { extractPalette, averageColor, adjustColor, defaultAdj, colorFromHex, toneScale, nextHex } from './color.js';

export const DEFAULT_NAME = 'Untitled';

export const LAYOUTS = [
  { id: 'full', label: 'Full', title: 'Image, palette and composition' },
  { id: 'select', label: 'Selection', title: 'Image and palette' },
  { id: 'colors', label: 'Colors', title: 'Palette and composition, without image' },
  { id: 'compose', label: 'Composition', title: 'Only the composition grid' },
];

// default section proportions, per layout (fraction taken by the first panel)
const DEFAULT_SIZES = {
  full: { main: 0.5, side: 0.55 },
  select: { main: 0.58 },
  colors: { main: 0.42 },
};

const UI_KEY = 'palette-maker:ui';
function loadUi() {
  try {
    const ui = JSON.parse(localStorage.getItem(UI_KEY));
    if (!ui) return null;
    return {
      layout: LAYOUTS.some((l) => l.id === ui.layout) ? ui.layout : 'full',
      sizes: { ...structuredClone(DEFAULT_SIZES), ...ui.sizes },
    };
  } catch {
    return null;
  }
}

const IMG_NAME = 'Image', PAL_NAME = 'Palette', FREE_NAME = 'Free palette', COMP_NAME = 'Composition';
const stripExt = (n) => n.replace(/\.[^.]+$/, '');

/** First free name of the form "Base N". */
function nextName(base, list) {
  const used = new Set(list.map((t) => t.name));
  let i = list.length + 1;
  for (let k = 1; k <= list.length + 1; k++) if (!used.has(`${base} ${k}`)) { i = k; break; }
  return `${base} ${i}`;
}

class AppState {
  // current project
  projectId = $state(newProjectId());
  projectName = $state(DEFAULT_NAME);
  createdAt = Date.now();

  // Project tabs.
  //   images:       { id, name, palette (last palette used), zoom }    — the image lives in imgs[id]
  //   palettes:     { id, name, imageId, areas, rows, showAvg }         — areas selected on an image
  //                 { id, name, imageId: null, areas: [], bases, rows, showAvg } — free palette, created from scratch:
  //                 bases = [{ id, hex }], each base color becomes a column of tones
  //   compositions: { id, name, picks, adjRows, selectedRowId }
  // The active palette belongs to the active image, or is a free palette.
  images = $state([]);
  imgs = $state.raw({}); // tab id -> { src, w, h, data: ImageData, name, blob, thumb }
  palettes = $state([]);
  compositions = $state([]);
  activeImageId = $state(null);
  activePaletteId = $state(null);
  activeCompositionId = $state(null);
  // image tabs whose image must be rewritten (or deleted) in storage
  dirtyImages = new Set();

  selectedAreaId = $state(null);
  showHex = $state(true);
  // section under the pointer: Alt+1…9 switches tab there
  hoverPane = $state('image');

  // layout
  layout = $state('full');
  sizes = $state(structuredClone(DEFAULT_SIZES));

  #cache = new Map();
  #nextId = 1;

  constructor() {
    const ui = loadUi();
    if (ui) {
      this.layout = ui.layout;
      this.sizes = ui.sizes;
    }
    this.resetProject();
  }

  newId = () => this.#nextId++;

  // --- active tabs and direct access to their data (used by all components)
  imageTab = $derived(this.images.find((t) => t.id === this.activeImageId) ?? null);
  palette = $derived(this.palettes.find((p) => p.id === this.activePaletteId) ?? null);
  composition = $derived(this.compositions.find((c) => c.id === this.activeCompositionId) ?? null);

  get image() {
    return this.imgs[this.activeImageId] ?? null;
  }
  /** Is the active palette free (created from scratch, without an image)? */
  get isFree() {
    return this.palette?.imageId == null && !!this.palette;
  }
  get bases() {
    return this.palette?.bases ?? [];
  }
  set bases(v) {
    if (this.palette?.bases) this.palette.bases = v;
  }
  get areas() {
    return this.palette?.areas ?? [];
  }
  set areas(v) {
    if (this.palette) this.palette.areas = v;
  }
  get rows() {
    return this.palette?.rows ?? 6;
  }
  set rows(v) {
    if (this.palette) this.palette.rows = v;
  }
  get showAvg() {
    return this.palette?.showAvg ?? true;
  }
  set showAvg(v) {
    if (this.palette) this.palette.showAvg = v;
  }
  get zoom() {
    return this.imageTab?.zoom ?? 1;
  }
  set zoom(v) {
    if (this.imageTab) this.imageTab.zoom = v;
  }
  get picks() {
    return this.composition?.picks ?? [];
  }
  set picks(v) {
    if (this.composition) this.composition.picks = v;
  }
  get adjRows() {
    return this.composition?.adjRows ?? [];
  }
  set adjRows(v) {
    if (this.composition) this.composition.adjRows = v;
  }
  get selectedRowId() {
    return this.composition?.selectedRowId ?? null;
  }
  set selectedRowId(v) {
    if (this.composition) this.composition.selectedRowId = v;
  }

  // palettes ordered by image (image tab order), as the bar shows them; free ones at the end
  palettesOrdered = $derived([
    ...this.images.flatMap((t) => this.palettes.filter((p) => p.imageId === t.id)),
    ...this.palettes.filter((p) => p.imageId == null),
  ]);

  // there is something to work on (even without an image, if there are selections or saved rows)
  hasWork = $derived(
    Object.keys(this.imgs).length > 0 ||
      this.images.length > 1 ||
      this.compositions.length > 1 ||
      this.compositions.some((c) => c.picks.length || c.adjRows.length) ||
      this.palettes.some((p) => p.imageId == null)
  );

  // palette per area (cached: during a drag only the changing area is recomputed)
  columns = $derived.by(() => {
    if (this.isFree) {
      // free palette: one column of tones per base color; the "average" is the base color itself
      const rows = this.rows;
      return this.bases.map((b) => ({ area: { id: b.id, color: b.hex, base: true }, colors: toneScale(b.hex, rows), avg: colorFromHex(b.hex) }));
    }
    const image = this.image;
    if (!image) return [];
    const rows = this.rows;
    return this.areas
      .filter((a) => a.w >= 2 && a.h >= 2)
      .map((area) => {
        const key = `${this.activeImageId}|${area.x},${area.y},${area.w},${area.h},${rows}`;
        let entry = this.#cache.get(key);
        if (!entry) {
          entry = { colors: extractPalette(image.data, area, rows), avg: averageColor(image.data, area) };
          if (this.#cache.size > 800) this.#cache.clear();
          this.#cache.set(key, entry);
        }
        return { area, ...entry };
      });
  });

  pickKeys = $derived(new Set(this.picks.map((p) => p.key)));

  // average lightness of the base colors: the contrast pivot
  pivotL = $derived(this.picks.length ? this.picks.reduce((s, p) => s + p.L, 0) / this.picks.length : 0.5);

  composed = $derived(
    this.adjRows.map((row) => ({
      row,
      colors: this.picks.map((p) => adjustColor(p, row.adj, this.pivotL)),
    }))
  );

  // ---------------------------------------------------------------------------
  // image tabs

  #makePalette(imageId, name) {
    return { id: this.newId(), name: name ?? nextName(PAL_NAME, this.palettes), imageId, areas: [], rows: 6, showAvg: true };
  }

  /** New image tab (empty or with an image) with its first palette; becomes active. */
  addImageTab(image = null) {
    const tab = { id: this.newId(), name: image?.name ? stripExt(image.name) : nextName(IMG_NAME, this.images), palette: null, zoom: 1 };
    const pal = this.#makePalette(tab.id);
    tab.palette = pal.id;
    const i = this.images.findIndex((t) => t.id === this.activeImageId);
    this.images.splice(i < 0 ? this.images.length : i + 1, 0, tab);
    this.palettes.push(pal);
    if (image) {
      this.imgs = { ...this.imgs, [tab.id]: image };
      this.dirtyImages.add(tab.id);
    }
    this.selectImage(tab.id);
    return tab;
  }

  selectImage(id) {
    const tab = this.images.find((t) => t.id === id);
    if (!tab) return;
    this.activeImageId = id;
    this.selectedAreaId = null;
    const own = this.palettes.filter((p) => p.imageId === id);
    let pal = own.find((p) => p.id === tab.palette) ?? own[0];
    if (!pal) {
      pal = this.#makePalette(id);
      this.palettes.push(pal);
    }
    this.activePaletteId = pal.id;
    tab.palette = pal.id;
  }

  /**
   * Loads an image: into the active tab if it is empty, otherwise into a new tab,
   * so no image (and no area) is ever replaced.
   */
  setImage(image) {
    const tab = this.imageTab;
    if (tab && !this.imgs[tab.id]) {
      this.imgs = { ...this.imgs, [tab.id]: image };
      this.dirtyImages.add(tab.id);
      if (/^(Image|Immagine) \d+$/.test(tab.name) && image.name) tab.name = stripExt(image.name);
      tab.zoom = 1;
      for (const p of this.palettes) if (p.imageId === tab.id) p.areas = [];
      this.selectedAreaId = null;
      // with a free palette active, switch to the image's palette to select its areas
      if (this.isFree) this.selectImage(tab.id);
    } else {
      this.addImageTab(image);
    }
    // an unnamed project takes the file name
    if (this.projectName === DEFAULT_NAME && image.name) this.projectName = stripExt(image.name);
  }

  removeImageTab(id) {
    const i = this.images.findIndex((t) => t.id === id);
    if (i < 0) return;
    const img = this.imgs[id];
    if (img) {
      // the image URL stays valid: undo can bring the tab back
      const { [id]: _, ...rest } = this.imgs;
      this.imgs = rest;
    }
    this.dirtyImages.add(id); // on save the image is deleted from storage
    this.palettes = this.palettes.filter((p) => p.imageId !== id);
    this.images.splice(i, 1);
    if (!this.images.length) {
      this.addImageTab();
    } else if (this.activeImageId === id) {
      this.selectImage(this.images[Math.min(i, this.images.length - 1)].id);
    }
  }

  // ---------------------------------------------------------------------------
  // palette tabs

  selectPalette(id) {
    const pal = this.palettes.find((p) => p.id === id);
    if (!pal) return;
    if (pal.imageId == null) {
      // free palette: the active image stays as it is
      if (this.activePaletteId !== id) this.selectedAreaId = null;
    } else if (pal.imageId !== this.activeImageId) {
      this.activeImageId = pal.imageId;
      this.selectedAreaId = null;
    }
    this.activePaletteId = id;
    const tab = this.images.find((t) => t.id === pal.imageId);
    if (tab) tab.palette = id;
  }

  /** New palette on the active image (copy of the given palette, if any). */
  addPalette(from = null) {
    const pal = this.#makePalette(from ? from.imageId : this.activeImageId, from ? `${from.name} (copy)` : undefined);
    if (from) {
      pal.rows = from.rows;
      pal.showAvg = from.showAvg;
      pal.areas = from.areas.map((a) => ({ ...a, id: this.newId() }));
      if (from.bases) pal.bases = from.bases.map((b) => ({ ...b, id: this.newId() }));
      this.palettes.splice(this.palettes.findIndex((p) => p.id === from.id) + 1, 0, pal);
    } else {
      this.palettes.push(pal);
    }
    this.selectPalette(pal.id);
  }

  /** New free palette, created from scratch (with the given base colors); becomes active. */
  addFreePalette(hexes = []) {
    const pal = {
      id: this.newId(),
      name: nextName(FREE_NAME, this.palettes),
      imageId: null,
      areas: [],
      bases: hexes.map((hex) => ({ id: this.newId(), hex })),
      rows: 6,
      showAvg: true,
    };
    this.palettes.push(pal);
    this.selectPalette(pal.id);
    return pal;
  }

  removePalette(id) {
    const pal = this.palettes.find((p) => p.id === id);
    if (!pal) return;
    if (pal.imageId == null) {
      const free = this.palettes.filter((p) => p.imageId == null);
      const i = free.indexOf(pal);
      this.palettes = this.palettes.filter((p) => p.id !== id);
      if (this.activePaletteId === id) {
        const rest = free.filter((p) => p.id !== id);
        if (rest.length) this.selectPalette(rest[Math.min(i, rest.length - 1)].id);
        else this.selectImage(this.activeImageId);
      }
      return;
    }
    const group = this.palettes.filter((p) => p.imageId === pal.imageId);
    const i = group.indexOf(pal);
    this.palettes = this.palettes.filter((p) => p.id !== id);
    // every image has at least one palette
    if (group.length === 1) this.palettes.push(this.#makePalette(pal.imageId));
    if (this.activePaletteId === id) {
      const rest = this.palettes.filter((p) => p.imageId === pal.imageId);
      this.selectPalette(rest[Math.min(i, rest.length - 1)].id);
    }
  }

  // ---------------------------------------------------------------------------
  // composition tabs

  addComposition(from = null) {
    const c = {
      id: this.newId(),
      name: from ? `${from.name} (copy)` : nextName(COMP_NAME, this.compositions),
      picks: from ? from.picks.map((p) => ({ ...p, id: this.newId() })) : [],
      adjRows: [],
      selectedRowId: null,
    };
    if (from) {
      for (const r of from.adjRows) {
        const row = { id: this.newId(), name: r.name, adj: { ...r.adj } };
        c.adjRows.push(row);
        if (r.id === from.selectedRowId) c.selectedRowId = row.id;
      }
      this.compositions.splice(this.compositions.findIndex((x) => x.id === from.id) + 1, 0, c);
    } else {
      this.compositions.push(c);
    }
    this.activeCompositionId = c.id;
  }

  selectComposition(id) {
    if (this.compositions.some((c) => c.id === id)) this.activeCompositionId = id;
  }

  removeComposition(id) {
    const i = this.compositions.findIndex((c) => c.id === id);
    if (i < 0) return;
    this.compositions.splice(i, 1);
    if (!this.compositions.length) this.addComposition();
    else if (this.activeCompositionId === id) this.activeCompositionId = this.compositions[Math.min(i, this.compositions.length - 1)].id;
  }

  // ---------------------------------------------------------------------------
  // common tab operations: kind = 'image' | 'palette' | 'composition'

  tabsOf(kind) {
    return kind === 'image' ? this.images : kind === 'palette' ? this.palettesOrdered : this.compositions;
  }

  activeOf(kind) {
    return kind === 'image' ? this.activeImageId : kind === 'palette' ? this.activePaletteId : this.activeCompositionId;
  }

  selectTab(kind, id) {
    if (kind === 'image') this.selectImage(id);
    else if (kind === 'palette') this.selectPalette(id);
    else this.selectComposition(id);
  }

  renameTab(kind, id, name) {
    const t = this.tabsOf(kind).find((x) => x.id === id);
    name = name.trim().slice(0, 80);
    if (t && name) t.name = name;
  }

  /** Moves a tab; palettes only among those of the same image. */
  moveTab(kind, fromId, toId) {
    const list = kind === 'image' ? this.images : kind === 'palette' ? this.palettes : this.compositions;
    const from = list.findIndex((t) => t.id === fromId);
    const to = list.findIndex((t) => t.id === toId);
    if (from < 0 || to < 0 || from === to) return;
    if (kind === 'palette' && list[from].imageId !== list[to].imageId) return;
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
  }

  /** Does the tab hold work that would be lost by closing it? */
  tabHasContent(kind, id) {
    if (kind === 'image') return !!this.imgs[id] || this.palettes.some((p) => p.imageId === id && p.areas.length);
    if (kind === 'palette') {
      const p = this.palettes.find((x) => x.id === id);
      return !!(p && (p.areas.length || p.bases?.length));
    }
    const c = this.compositions.find((x) => x.id === id);
    return !!(c && (c.picks.length || c.adjRows.length));
  }

  closeTab(kind, id) {
    if (kind === 'image') this.removeImageTab(id);
    else if (kind === 'palette') this.removePalette(id);
    else this.removeComposition(id);
  }

  duplicateTab(kind, id) {
    if (kind === 'palette') this.addPalette(this.palettes.find((p) => p.id === id));
    else if (kind === 'composition') this.addComposition(this.compositions.find((c) => c.id === id));
  }

  // ---------------------------------------------------------------------------

  removeArea(id) {
    if (this.isFree) this.bases = this.bases.filter((b) => b.id !== id);
    else this.areas = this.areas.filter((a) => a.id !== id);
    if (this.selectedAreaId === id) this.selectedAreaId = null;
  }

  // --- base colors of the active free palette

  /** Appends base colors (or replaces them all); selects the first one added. */
  addBases(hexes, replace = false) {
    if (!this.isFree || !hexes.length) return;
    const added = hexes.map((hex) => ({ id: this.newId(), hex }));
    this.bases = replace ? added : [...this.bases, ...added];
    this.selectedAreaId = added[0].id;
  }

  /** One more color, matching the last one. */
  addBase() {
    this.addBases([nextHex(this.bases.map((b) => b.hex))]);
  }

  setBase(id, hex) {
    const b = this.bases.find((x) => x.id === id);
    if (b) b.hex = hex;
  }

  moveBase(fromId, toId) {
    const list = [...this.bases];
    const from = list.findIndex((b) => b.id === fromId);
    const to = list.findIndex((b) => b.id === toId);
    if (from < 0 || to < 0 || from === to) return;
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    this.bases = list;
  }

  togglePick(color, area, kind = 'palette') {
    const key = `${area.id}|${kind}|${color.hex}`;
    if (this.pickKeys.has(key)) {
      this.picks = this.picks.filter((p) => p.key !== key);
    } else {
      this.picks.push({ id: this.newId(), key, hex: color.hex, L: color.L, a: color.a, bb: color.bb, areaColor: area.color });
    }
  }

  /**
   * Selects a group of colors (a palette row or column) in one go:
   * if they are all already selected it removes them, otherwise it adds the missing ones, in order.
   * items: [{ color, area, kind }]
   */
  togglePickGroup(items) {
    const keyOf = (it) => `${it.area.id}|${it.kind ?? 'palette'}|${it.color.hex}`;
    const keys = items.map(keyOf);
    if (!keys.length) return;
    if (keys.every((k) => this.pickKeys.has(k))) {
      const drop = new Set(keys);
      this.picks = this.picks.filter((p) => !drop.has(p.key));
      return;
    }
    const seen = new Set(this.pickKeys);
    for (const it of items) {
      const key = keyOf(it);
      if (seen.has(key)) continue;
      seen.add(key);
      const c = it.color;
      this.picks.push({ id: this.newId(), key, hex: c.hex, L: c.L, a: c.a, bb: c.bb, areaColor: it.area.color });
    }
  }

  /** How many colors of the group are selected: 'all' | 'some' | 'none'. */
  groupState(items) {
    const n = items.filter((it) => this.pickKeys.has(`${it.area.id}|${it.kind ?? 'palette'}|${it.color.hex}`)).length;
    return n && n === items.length ? 'all' : n ? 'some' : 'none';
  }

  removePick(id) {
    this.picks = this.picks.filter((p) => p.id !== id);
  }

  movePick(from, to) {
    const p = [...this.picks];
    const [item] = p.splice(from, 1);
    p.splice(to, 0, item);
    this.picks = p;
  }

  addRow(fromRow = null) {
    const row = {
      id: this.newId(),
      name: fromRow ? `${fromRow.name} (copy)` : `Variant ${this.adjRows.length + 1}`,
      adj: fromRow ? { ...fromRow.adj } : defaultAdj(),
    };
    if (fromRow) {
      const i = this.adjRows.findIndex((r) => r.id === fromRow.id);
      this.adjRows.splice(i + 1, 0, row);
    } else {
      this.adjRows.push(row);
    }
    this.selectedRowId = row.id;
  }

  removeRow(id) {
    const i = this.adjRows.findIndex((r) => r.id === id);
    this.adjRows = this.adjRows.filter((r) => r.id !== id);
    if (this.selectedRowId === id) {
      this.selectedRowId = this.adjRows[Math.min(i, this.adjRows.length - 1)]?.id ?? null;
    }
  }

  resetSize(layout, key) {
    this.sizes[layout][key] = DEFAULT_SIZES[layout][key];
  }

  // ---------------------------------------------------------------------------
  // history (undo / redo): see history.svelte.js

  /**
   * Project state for the history. key: only the content (tabs, areas, colors,
   * rows, images), without what is "view" (active tabs, selected row):
   * switching tabs does not create an undo step.
   */
  historyState() {
    const data = { images: this.images.map((t) => ({ id: t.id, name: t.name })), palettes: this.palettes, compositions: this.compositions };
    const json = JSON.stringify(data);
    const content = JSON.stringify(data, (k, v) => (k === 'selectedRowId' ? undefined : v));
    const imgs = this.imgs;
    const imgKey = Object.entries(imgs).map(([id, img]) => `${id}:${img.src}`).join(',');
    return {
      projectId: this.projectId,
      key: content + '|' + imgKey,
      json,
      imgs,
      view: { image: this.activeImageId, palette: this.activePaletteId, composition: this.activeCompositionId },
    };
  }

  /** Restores the project to a history state, showing the tabs of that time. */
  restoreHistory(e) {
    const data = JSON.parse(e.json);
    const prev = new Map(this.images.map((t) => [t.id, t]));
    this.images = data.images.map((t) => ({ id: t.id, name: t.name, palette: prev.get(t.id)?.palette ?? null, zoom: prev.get(t.id)?.zoom ?? 1 }));
    // changed images (removed or restored) must be rewritten in storage
    for (const id of new Set([...Object.keys(this.imgs), ...Object.keys(e.imgs)])) {
      if (this.imgs[id] !== e.imgs[id]) this.dirtyImages.add(Number(id));
    }
    this.imgs = e.imgs;
    this.palettes = data.palettes;
    this.compositions = data.compositions;
    this.selectedAreaId = null;
    const v = e.view;
    this.activeCompositionId = this.compositions.some((c) => c.id === v.composition) ? v.composition : this.compositions[0].id;
    const pal = this.palettes.find((p) => p.id === v.palette);
    // the active image must exist even when the palette is free
    if (!pal || pal.imageId == null) this.selectImage(this.images.some((t) => t.id === v.image) ? v.image : this.images[0].id);
    if (pal) this.selectPalette(pal.id);
  }

  /** Project data to save (images travel separately). */
  snapshot() {
    return {
      version: 2,
      id: this.projectId,
      name: this.projectName,
      createdAt: this.createdAt,
      images: this.images.map((t) => {
        const img = this.imgs[t.id];
        return { id: t.id, name: t.name, palette: t.palette, image: img ? { name: img.name, w: img.w, h: img.h } : null };
      }),
      palettes: this.palettes,
      compositions: this.compositions,
      active: { image: this.activeImageId, palette: this.activePaletteId, composition: this.activeCompositionId },
    };
  }

  /**
   * Loads a project (already validated data, v2 format) with its decoded images:
   * imgs = { tab id: image }. dirty = tabs whose image must be rewritten.
   */
  loadProject(d, imgs = {}, dirty = []) {
    for (const img of Object.values(this.imgs)) URL.revokeObjectURL(img.src);
    this.projectId = d.id;
    this.projectName = d.name;
    this.createdAt = d.createdAt;
    this.images = d.images.map((t) => ({ id: t.id, name: t.name, palette: t.palette, zoom: 1 }));
    this.imgs = imgs;
    this.palettes = d.palettes;
    this.compositions = d.compositions;
    this.dirtyImages = new Set(dirty);
    this.selectedAreaId = null;
    this.#cache = new Map();
    // new ids start after the project's ones
    this.#nextId = maxId(d) + 1;
    this.activeCompositionId = d.active.composition;
    this.activeImageId = null;
    this.selectImage(d.active.image);
    this.selectPalette(d.active.palette);
  }

  /** New, empty project. */
  resetProject() {
    this.loadProject(emptyProject(), {});
  }

  saveUi() {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify({ layout: this.layout, sizes: this.sizes }));
    } catch {
      /* storage unavailable: never mind */
    }
  }
}

/** Highest id used in the project (tabs, areas, colors, rows). */
export function maxId(d) {
  let m = 0;
  for (const t of d.images) m = Math.max(m, t.id);
  for (const p of d.palettes) m = Math.max(m, p.id, ...p.areas.map((a) => a.id), ...(p.bases ?? []).map((b) => b.id));
  for (const c of d.compositions) m = Math.max(m, c.id, ...c.picks.map((p) => p.id), ...c.adjRows.map((r) => r.id));
  return m;
}

/** Structure of an empty project: one tab per kind. */
export function emptyProject(name = DEFAULT_NAME) {
  return {
    id: newProjectId(),
    name,
    createdAt: Date.now(),
    images: [{ id: 1, name: `${IMG_NAME} 1`, palette: 2, image: null }],
    palettes: [{ id: 2, name: `${PAL_NAME} 1`, imageId: 1, areas: [], rows: 6, showAvg: true }],
    compositions: [{ id: 3, name: `${COMP_NAME} 1`, picks: [], adjRows: [], selectedRowId: null }],
    active: { image: 1, palette: 2, composition: 3 },
  };
}

export function newProjectId() {
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export const app = new AppState();
