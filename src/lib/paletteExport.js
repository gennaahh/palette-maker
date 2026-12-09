// Esportazione della palette attiva in CSS (variabili custom) e JSON.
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

function cssColor(c, format) {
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
  const lines = [`/* ${app.palette?.name ?? 'Palette'}${app.imageTab ? ` · ${app.imageTab.name}` : ''} — Palette Maker */`, ':root {'];
  for (const { index, col } of paletteData()) {
    lines.push(`  /* area ${index} */`);
    col.colors.forEach((c, j) => lines.push(`  --${p}-${index}-${j + 1}: ${cssColor(c, format)};`));
    if (avg) lines.push(`  --${p}-${index}-avg: ${cssColor(col.avg, format)};`);
  }
  lines.push('}');
  return lines.join('\n') + '\n';
}

export function buildJson({ prefix, avg }) {
  const color = (c) => ({ hex: c.hex.toUpperCase(), rgb: [c.r, c.g, c.b], oklch: oklch(c) });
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
