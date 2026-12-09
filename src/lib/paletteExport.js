// Esportazione della palette o della composizione attiva in CSS (variabili custom) e JSON.
import { ADJUSTMENTS } from './color.js';
import { app } from './state.svelte.js';

export function slug(s, fallback = 'palette') {
  return (
    String(s)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || fallback
  );
}

const r3 = (v) => Math.round(v * 1000) / 1000;

/** Componenti OKLCH di un colore con L, a, bb (OKLab). */
function oklch(c) {
  const C = Math.hypot(c.a, c.bb);
  let h = (Math.atan2(c.bb, c.a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l: r3(c.L), c: r3(C), h: C < 0.002 ? 0 : Math.round(h * 10) / 10 };
}

export const FORMATS = [
  { id: 'hex', label: 'HEX' },
  { id: 'rgb', label: 'RGB' },
  { id: 'oklch', label: 'OKLCH' },
];

const fromHex = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function cssColor(c, format) {
  if (format === 'rgb' && c.r == null) {
    const [r, g, b] = fromHex(c.hex);
    return `rgb(${r} ${g} ${b})`;
  }
  if (format === 'rgb') return `rgb(${c.r} ${c.g} ${c.b})`;
  if (format === 'oklch') {
    const o = oklch(c);
    return `oklch(${Math.round(o.l * 1000) / 10}% ${o.c} ${o.h})`;
  }
  return c.hex.toLowerCase();
}

/** Dati della palette attiva: aree in ordine, colori dal più chiaro al più scuro. */
function paletteData() {
  return app.columns.map((col, i) => ({ index: i + 1, col }));
}

export function buildCss({ prefix, format, avg }) {
  const p = slug(prefix);
  const free = app.isFree;
  const source = free ? '' : app.imageTab ? ` · ${app.imageTab.name}` : '';
  const lines = [`/* ${app.palette?.name ?? 'Palette'}${source} — Palette Maker */`, ':root {'];
  for (const { index, col } of paletteData()) {
    lines.push(free ? `  /* colore ${index}: ${col.area.color} */` : `  /* area ${index} */`);
    col.colors.forEach((c, j) => lines.push(`  --${p}-${index}-${j + 1}: ${cssColor(c, format)};`));
    if (avg) lines.push(`  --${p}-${index}-${free ? 'base' : 'avg'}: ${cssColor(col.avg, format)};`);
  }
  lines.push('}');
  return lines.join('\n') + '\n';
}

const jsonColor = (c) => ({ hex: c.hex.toUpperCase(), rgb: c.r == null ? fromHex(c.hex) : [c.r, c.g, c.b], oklch: oklch(c) });

export function buildJson({ prefix, avg }) {
  const color = jsonColor;
  if (app.isFree) {
    // palette libera: per ogni colore base la sua scala di toni
    const data = {
      name: app.palette?.name ?? 'Palette',
      id: slug(prefix),
      image: null,
      tonesPerColor: app.rows,
      colors: paletteData().map(({ index, col }) => ({
        index,
        ...(avg ? { base: color(col.avg) } : {}),
        tones: col.colors.map(color),
      })),
      exportedAt: new Date().toISOString(),
    };
    return JSON.stringify(data, null, 2) + '\n';
  }
  const data = {
    name: app.palette?.name ?? 'Palette',
    id: slug(prefix),
    image: app.image ? { name: app.imageTab?.name ?? app.image.name, width: app.image.w, height: app.image.h } : null,
    colorsPerArea: app.rows,
    areas: paletteData().map(({ index, col }) => ({
      index,
      rect: { x: col.area.x, y: col.area.y, width: col.area.w, height: col.area.h },
      colors: col.colors.map((c) => ({ ...color(c), share: Math.round(c.weight * 1000) / 10 })),
      ...(avg ? { average: color(col.avg) } : {}),
    })),
    exportedAt: new Date().toISOString(),
  };
  return JSON.stringify(data, null, 2) + '\n';
}

export function downloadText(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------------------
// composizione: riga Base (colori selezionati) + una riga per ogni variante

/** Righe della composizione attiva con un nome di variabile unico per ognuna. */
function compositionRows() {
  const used = new Set();
  const key = (name) => {
    const base = slug(name, 'riga');
    let k = base;
    for (let i = 2; used.has(k); i++) k = `${base}-${i}`;
    used.add(k);
    return k;
  };
  return [
    { name: 'Base', key: key('base'), adj: null, colors: app.picks },
    ...app.composed.map(({ row, colors }) => ({ name: row.name, key: key(row.name), adj: row.adj, colors })),
  ];
}

export function buildCompositionCss({ prefix, format }) {
  const p = slug(prefix, 'composizione');
  const lines = [`/* ${app.composition?.name ?? 'Composizione'} — Palette Maker */`, ':root {'];
  for (const row of compositionRows()) {
    lines.push(`  /* ${row.name.replace(/\*\//g, '')} */`);
    row.colors.forEach((c, j) => lines.push(`  --${p}-${row.key}-${j + 1}: ${cssColor(c, format)};`));
  }
  lines.push('}');
  return lines.join('\n') + '\n';
}

export function buildCompositionJson({ prefix }) {
  const data = {
    name: app.composition?.name ?? 'Composizione',
    id: slug(prefix, 'composizione'),
    colors: app.picks.length,
    rows: compositionRows().map((row) => ({
      name: row.name,
      id: row.key,
      ...(row.adj ? { adjustments: Object.fromEntries(ADJUSTMENTS.map((a) => [a.key, row.adj[a.key] ?? 0])) } : {}),
      colors: row.colors.map(jsonColor),
    })),
    exportedAt: new Date().toISOString(),
  };
  return JSON.stringify(data, null, 2) + '\n';
}

// ---------------------------------------------------------------------------
// PNG: la griglia disegnata su un canvas, a risoluzione doppia

export const BACKGROUNDS = [
  { id: 'none', label: 'Trasparente', fill: null, text: '#8a8f98' },
  { id: 'light', label: 'Chiaro', fill: '#ffffff', text: '#5b616b' },
  { id: 'dark', label: 'Scuro', fill: '#17181c', text: '#a3a8b2' },
];

const SCALE = 2;
const CW = 120; // larghezza di una colonna
const PAD = 24;
const RADIUS = 10;
const MONO = '12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const onColor = (c) => ((c.L ?? 0.5) > 0.62 ? 'rgba(0,0,0,0.72)' : 'rgba(255,255,255,0.9)');

function newCanvas(w, h, bg) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * SCALE);
  c.height = Math.ceil(h * SCALE);
  const g = c.getContext('2d');
  g.scale(SCALE, SCALE);
  if (bg.fill) {
    g.fillStyle = bg.fill;
    g.fillRect(0, 0, w, h);
  }
  return { c, g };
}

/** Disegna una cella; caption: testo piccolo sopra l'HEX (es. "MEDIA"). */
function cell(g, x, y, w, h, color, labels, caption) {
  g.fillStyle = color.hex;
  g.fillRect(x, y, w, h);
  if (!labels) return;
  g.fillStyle = onColor(color);
  g.textBaseline = 'alphabetic';
  g.font = MONO;
  g.fillText(color.hex.toUpperCase(), x + 9, y + h - 10);
  if (caption) {
    g.font = `600 10px ${SANS}`;
    g.fillText(caption, x + 9, y + h - 26);
  }
}

/** Ritaglio arrotondato attorno a un blocco di celle. */
function withRound(g, x, y, w, h, fn) {
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, RADIUS);
  g.clip();
  fn();
  g.restore();
}

function renderPaletteCanvas({ avg, labels, bg }) {
  const cols = app.columns;
  const CH = labels ? 52 : 40;
  const rows = Math.max(1, ...cols.map((c) => c.colors.length));
  const gridW = cols.length * CW;
  const avgH = avg ? (labels ? 52 : 40) : 0;
  const w = gridW + PAD * 2;
  const h = PAD * 2 + rows * CH + (avg ? 10 + avgH : 0);
  const { c, g } = newCanvas(w, h, bg);
  withRound(g, PAD, PAD, gridW, rows * CH, () => {
    cols.forEach((col, i) => col.colors.forEach((color, j) => cell(g, PAD + i * CW, PAD + j * CH, CW, CH, color, labels)));
  });
  if (avg) {
    const y = PAD + rows * CH + 10;
    withRound(g, PAD, y, gridW, avgH, () => {
      const caption = app.isFree ? 'BASE' : 'MEDIA';
      cols.forEach((col, i) => cell(g, PAD + i * CW, y, CW, avgH, col.avg, labels, caption));
    });
  }
  return c;
}

function renderCompositionCanvas({ labels, bg }) {
  const rows = compositionRows();
  const n = app.picks.length;
  const CH = labels ? 52 : 40;
  const nameW = labels ? 150 : 0;
  const gridW = n * CW;
  const w = PAD * 2 + nameW + gridW;
  const h = PAD * 2 + rows.length * CH;
  const { c, g } = newCanvas(w, h, bg);
  const x0 = PAD + nameW;
  if (labels) {
    g.textBaseline = 'middle';
    rows.forEach((row, r) => {
      g.fillStyle = bg.text;
      g.font = `${r === 0 ? 600 : 500} 13px ${SANS}`;
      let name = row.name;
      while (g.measureText(name).width > nameW - 16 && name.length > 1) name = name.slice(0, -2) + '…';
      g.fillText(name, PAD, PAD + r * CH + CH / 2);
    });
  }
  withRound(g, x0, PAD, gridW, rows.length * CH, () => {
    rows.forEach((row, r) => row.colors.forEach((color, j) => cell(g, x0 + j * CW, PAD + r * CH, CW, CH, color, labels)));
  });
  return c;
}

/** Canvas della palette o della composizione attiva. */
export function renderPng(source, { avg = true, labels = true, background = 'none' } = {}) {
  const bg = BACKGROUNDS.find((b) => b.id === background) ?? BACKGROUNDS[0];
  return source === 'palette' ? renderPaletteCanvas({ avg, labels, bg }) : renderCompositionCanvas({ labels, bg });
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const canvasBlob = (canvas) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG non generato'))), 'image/png'));
