// Stato condiviso dell'app.
import { extractPalette, averageColor, adjustColor, defaultAdj } from './color.js';

export const LAYOUTS = [
  { id: 'full', label: 'Completo', title: 'Immagine, palette e composizione' },
  { id: 'select', label: 'Selezione', title: 'Immagine e palette' },
  { id: 'colors', label: 'Colori', title: 'Palette e composizione, senza immagine' },
  { id: 'compose', label: 'Composizione', title: 'Solo la griglia di composizione' },
];

// proporzioni di default delle sezioni, per layout (frazione occupata dal primo pannello)
const DEFAULT_SIZES = {
  full: { main: 0.5, side: 0.55 },
  select: { main: 0.58 },
  colors: { main: 0.42 },
};

const UI_KEY = 'palette-maker:ui';
const WORK_KEY = 'palette-maker:work';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// selezioni e righe salvate; i dati non validi vengono scartati
function loadWork() {
  try {
    const w = JSON.parse(localStorage.getItem(WORK_KEY));
    if (!w) return null;
    const picks = (Array.isArray(w.picks) ? w.picks : []).filter(
      (p) => p && isNum(p.id) && typeof p.hex === 'string' && /^#[0-9a-f]{6}$/i.test(p.hex) && isNum(p.L) && isNum(p.a) && isNum(p.bb)
    );
    const adjRows = (Array.isArray(w.adjRows) ? w.adjRows : [])
      .filter((r) => r && isNum(r.id) && r.adj && typeof r.adj === 'object')
      .map((r) => {
        const adj = defaultAdj();
        for (const k in adj) if (isNum(r.adj[k])) adj[k] = r.adj[k];
        return { id: r.id, name: String(r.name ?? 'Variante'), adj };
      });
    const selectedRowId = adjRows.some((r) => r.id === w.selectedRowId) ? w.selectedRowId : null;
    return { picks, adjRows, selectedRowId };
  } catch {
    return null;
  }
}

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

class AppState {
  // immagine e aree
  image = $state(null); // { src, w, h, data: ImageData, name }
  areas = $state([]);
  selectedAreaId = $state(null);
  rows = $state(6);
  showHex = $state(true);
  showAvg = $state(true);

  // composizione
  picks = $state([]); // colori selezionati: { id, key, hex, L, a, bb, areaColor }
  adjRows = $state([]); // righe di regolazione: { id, name, adj }
  selectedRowId = $state(null);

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
    const work = loadWork();
    if (work) {
      this.picks = work.picks;
      this.adjRows = work.adjRows;
      this.selectedRowId = work.selectedRowId;
      // i nuovi id partono dopo quelli salvati
      this.#nextId = Math.max(0, ...work.picks.map((p) => p.id), ...work.adjRows.map((r) => r.id)) + 1;
    }
  }

  // c'è qualcosa su cui lavorare (anche senza immagine, se ci sono selezioni o righe salvate)
  hasWork = $derived(!!this.image || this.picks.length > 0 || this.adjRows.length > 0);

  newId = () => this.#nextId++;

  // palette per area (con cache: durante un trascinamento si ricalcola solo l'area che cambia)
  columns = $derived.by(() => {
    const image = this.image;
    if (!image) return [];
    return this.areas
      .filter((a) => a.w >= 2 && a.h >= 2)
      .map((area) => {
        const key = `${area.x},${area.y},${area.w},${area.h},${this.rows}`;
        let entry = this.#cache.get(key);
        if (!entry) {
          entry = { colors: extractPalette(image.data, area, this.rows), avg: averageColor(image.data, area) };
          if (this.#cache.size > 500) this.#cache.clear();
          this.#cache.set(key, entry);
        }
        return { area, ...entry };
      });
  });

  pickKeys = $derived(new Set(this.picks.map((p) => p.key)));

  // luminosità media dei colori base: è il perno del contrasto
  pivotL = $derived(this.picks.length ? this.picks.reduce((s, p) => s + p.L, 0) / this.picks.length : 0.5);

  composed = $derived(
    this.adjRows.map((row) => ({
      row,
      colors: this.picks.map((p) => adjustColor(p, row.adj, this.pivotL)),
    }))
  );

  setImage(image) {
    if (this.image) URL.revokeObjectURL(this.image.src);
    this.image = image;
    this.areas = [];
    this.selectedAreaId = null;
    this.#cache = new Map();
    // i colori già selezionati restano: si possono combinare colori da più immagini
  }

  removeArea(id) {
    this.areas = this.areas.filter((a) => a.id !== id);
    if (this.selectedAreaId === id) this.selectedAreaId = null;
  }

  togglePick(color, area, kind = 'palette') {
    const key = `${area.id}|${kind}|${color.hex}`;
    if (this.pickKeys.has(key)) {
      this.picks = this.picks.filter((p) => p.key !== key);
    } else {
      this.picks.push({ id: this.newId(), key, hex: color.hex, L: color.L, a: color.a, bb: color.bb, areaColor: area.color });
    }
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
      name: fromRow ? `${fromRow.name} (copia)` : `Variante ${this.adjRows.length + 1}`,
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

  resetSizes() {
    this.sizes[this.layout] && (this.sizes[this.layout] = structuredClone(DEFAULT_SIZES[this.layout]));
  }

  resetSize(layout, key) {
    this.sizes[layout][key] = DEFAULT_SIZES[layout][key];
  }

  saveWork() {
    try {
      localStorage.setItem(
        WORK_KEY,
        JSON.stringify({ picks: this.picks, adjRows: this.adjRows, selectedRowId: this.selectedRowId })
      );
    } catch {
      /* storage non disponibile o pieno */
    }
  }

  saveUi() {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify({ layout: this.layout, sizes: this.sizes }));
    } catch {
      /* storage non disponibile: pazienza */
    }
  }
}

export const app = new AppState();
