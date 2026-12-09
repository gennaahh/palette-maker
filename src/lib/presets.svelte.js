// Preset di composizione: insiemi di righe di regolazione (nome + valori), senza colori,
// riutilizzabili su qualsiasi selezione e progetto. Salvati nel localStorage (sono piccoli),
// esportabili e importabili come file .json.
import { app, newProjectId } from './state.svelte.js';
import { defaultAdj } from './color.js';
import { toast } from './toast.svelte.js';

const KEY = 'palette-maker:presets';
export const PRESET_FORMAT = 'palette-maker-presets';
const VERSION = 1;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function sanitizeRows(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r && r.adj && typeof r.adj === 'object')
    .slice(0, 50)
    .map((r) => {
      const adj = defaultAdj();
      for (const k in adj) if (isNum(r.adj[k])) adj[k] = Math.round(r.adj[k]);
      return { name: String(r.name ?? 'Variante').slice(0, 80), adj };
    });
}

function sanitizePreset(p) {
  if (!p || typeof p !== 'object') return null;
  const rows = sanitizeRows(p.rows);
  if (!rows.length) return null;
  return {
    id: typeof p.id === 'string' && p.id ? p.id : newProjectId(),
    name: (typeof p.name === 'string' && p.name.trim() ? p.name.trim() : 'Preset').slice(0, 80),
    createdAt: isNum(p.createdAt) ? p.createdAt : Date.now(),
    rows,
  };
}

function load() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list.map(sanitizePreset).filter(Boolean) : [];
  } catch {
    return [];
  }
}

class Presets {
  list = $state(load());
  open = $state(false); // finestra dei preset aperta

  #persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.list));
      return true;
    } catch {
      toast.show('Impossibile salvare i preset nel browser', 4000);
      return false;
    }
  }

  /** Salva le righe attuali della composizione come preset (sovrascrive se il nome esiste). */
  saveCurrent(name) {
    name = name.trim() || `Preset ${this.list.length + 1}`;
    const rows = app.adjRows.map((r) => ({ name: r.name, adj: { ...r.adj } }));
    if (!rows.length) return false;
    const existing = this.list.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      if (!confirm(`Esiste già un preset «${existing.name}». Sovrascriverlo?`)) return false;
      this.list = this.list.map((p) => (p.id === existing.id ? { ...p, rows } : p));
    } else {
      this.list = [{ id: newProjectId(), name, createdAt: Date.now(), rows }, ...this.list];
    }
    if (this.#persist()) toast.show(`Preset «${name}» salvato`);
    return true;
  }

  /** Applica un preset alle righe della composizione: 'replace' o 'append'. */
  apply(id, mode = 'replace') {
    const preset = this.list.find((p) => p.id === id);
    if (!preset) return;
    const rows = preset.rows.map((r) => ({ id: app.newId(), name: r.name, adj: { ...r.adj } }));
    app.adjRows = mode === 'append' ? [...app.adjRows, ...rows] : rows;
    app.selectedRowId = rows[0]?.id ?? null;
    toast.show(mode === 'append' ? `Aggiunte ${rows.length} righe da «${preset.name}»` : `Applicato «${preset.name}»`);
  }

  rename(id, name) {
    name = name.trim();
    if (!name) return;
    this.list = this.list.map((p) => (p.id === id ? { ...p, name: name.slice(0, 80) } : p));
    this.#persist();
  }

  remove(ids) {
    this.list = this.list.filter((p) => !ids.includes(p.id));
    this.#persist();
  }

  exportPresets(ids) {
    const presets = this.list.filter((p) => ids.includes(p.id)).map(({ name, createdAt, rows }) => ({ name, createdAt, rows }));
    if (!presets.length) return;
    const file = { format: PRESET_FORMAT, version: VERSION, exportedAt: new Date().toISOString(), presets };
    const slug =
      presets[0].name
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase() || 'preset';
    const date = new Date().toISOString().slice(0, 10);
    const name = presets.length === 1 ? `preset-${slug}.json` : `palette-maker-${presets.length}-preset-${date}.json`;
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.show(presets.length === 1 ? 'Preset esportato' : `${presets.length} preset esportati`);
  }

  /** Importa file di preset. I nomi già presenti ricevono un suffisso, nulla viene sovrascritto. */
  async importFiles(files) {
    let imported = 0, failed = 0;
    const added = [];
    for (const file of files) {
      try {
        const json = JSON.parse(await file.text());
        if (json?.format !== PRESET_FORMAT || !Array.isArray(json.presets)) {
          failed++;
          continue;
        }
        for (const raw of json.presets) {
          const p = sanitizePreset({ ...raw, id: null });
          if (!p) {
            failed++;
            continue;
          }
          const taken = (n) => [...added, ...this.list].some((x) => x.name.toLowerCase() === n.toLowerCase());
          let name = p.name;
          for (let i = 2; taken(name); i++) name = `${p.name} (${i})`;
          added.push({ ...p, name });
          imported++;
        }
      } catch {
        failed++;
      }
    }
    if (added.length) {
      this.list = [...added, ...this.list];
      this.#persist();
    }
    const parts = [];
    if (imported) parts.push(imported === 1 ? '1 preset importato' : `${imported} preset importati`);
    if (failed) parts.push(failed === 1 ? '1 file non valido' : `${failed} file non validi`);
    toast.show(parts.join(' · ') || 'Nessun preset da importare', failed ? 5000 : 2200);
    return imported;
  }
}

export const presets = new Presets();

/** Legge il campo "format" di un file JSON, per capire se contiene progetti o preset. */
export async function jsonFormat(file) {
  try {
    return JSON.parse(await file.text())?.format ?? null;
  } catch {
    return null;
  }
}
