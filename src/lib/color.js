// Utility colore: conversioni sRGB <-> OKLab, estrazione palette via k-means, ordinamento a gradiente.

const toLinear = (c) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

export function rgbToOklab(r, g, b) {
  const lr = toLinear(r), lg = toLinear(g), lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

// PRNG deterministico: stessa area => stessa palette.
export function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_SAMPLES = 5000;

/** Campiona i pixel di un'area rettangolare (coordinate in pixel di imageData). */
function samplePixels(imageData, rect) {
  const { width, data } = imageData;
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(imageData.width, Math.ceil(rect.x + rect.w));
  const y1 = Math.min(imageData.height, Math.ceil(rect.y + rect.h));
  const area = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  if (area === 0) return null;
  const step = Math.max(1, Math.sqrt(area / MAX_SAMPLES));

  const rgb = [];
  const lab = [];
  for (let y = y0; y < y1; y += step) {
    const yi = Math.floor(y);
    for (let x = x0; x < x1; x += step) {
      const i = (yi * width + Math.floor(x)) * 4;
      if (data[i + 3] < 128) continue; // ignora pixel trasparenti
      const r = data[i], g = data[i + 1], b = data[i + 2];
      rgb.push(r, g, b);
      lab.push(...rgbToOklab(r, g, b));
    }
  }
  if (!rgb.length) return null;
  return { rgb, lab: Float64Array.from(lab), n: rgb.length / 3 };
}

const dist2 = (a, i, c, j) => {
  const d0 = a[i] - c[j], d1 = a[i + 1] - c[j + 1], d2 = a[i + 2] - c[j + 2];
  return d0 * d0 + d1 * d1 + d2 * d2;
};

/**
 * Estrae k colori dall'area con k-means (k-means++ in spazio OKLab).
 * Ogni colore restituito è un pixel reale dell'immagine (il più vicino al centroide),
 * così si evitano tinte "medie" fangose. Ordinati per luminosità (chiaro -> scuro).
 */
export function extractPalette(imageData, rect, k) {
  const s = samplePixels(imageData, rect);
  if (!s) return [];
  const { lab, rgb, n } = s;
  const rand = mulberry32(
    (Math.round(rect.x) * 73856093) ^ (Math.round(rect.y) * 19349663) ^ (Math.round(rect.w) * 83492791) ^ (Math.round(rect.h) * 2654435761) ^ k
  );

  // --- k-means++ init ---
  const C = new Float64Array(k * 3);
  const minD = new Float64Array(n).fill(Infinity);
  let idx = Math.floor(rand() * n);
  for (let c = 0; c < k; c++) {
    C[c * 3] = lab[idx * 3];
    C[c * 3 + 1] = lab[idx * 3 + 1];
    C[c * 3 + 2] = lab[idx * 3 + 2];
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const d = dist2(lab, i * 3, C, c * 3);
      if (d < minD[i]) minD[i] = d;
      sum += minD[i];
    }
    if (sum === 0) {
      idx = Math.floor(rand() * n);
      continue;
    }
    let r = rand() * sum;
    idx = n - 1;
    for (let i = 0; i < n; i++) {
      r -= minD[i];
      if (r <= 0) { idx = i; break; }
    }
  }

  // --- Lloyd iterations ---
  const assign = new Int32Array(n);
  const acc = new Float64Array(k * 3);
  const count = new Int32Array(k);
  for (let iter = 0; iter < 25; iter++) {
    acc.fill(0);
    count.fill(0);
    let moved = false;
    for (let i = 0; i < n; i++) {
      let best = 0, bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = dist2(lab, i * 3, C, c * 3);
        if (d < bestD) { bestD = d; best = c; }
      }
      if (assign[i] !== best) { assign[i] = best; moved = true; }
      acc[best * 3] += lab[i * 3];
      acc[best * 3 + 1] += lab[i * 3 + 1];
      acc[best * 3 + 2] += lab[i * 3 + 2];
      count[best]++;
    }
    for (let c = 0; c < k; c++) {
      if (count[c]) {
        C[c * 3] = acc[c * 3] / count[c];
        C[c * 3 + 1] = acc[c * 3 + 1] / count[c];
        C[c * 3 + 2] = acc[c * 3 + 2] / count[c];
      }
    }
    if (!moved && iter > 0) break;
  }

  // --- rappresentante reale più vicino a ciascun centroide ---
  const colors = [];
  for (let c = 0; c < k; c++) {
    let best = -1, bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const d = dist2(lab, i * 3, C, c * 3);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0) continue;
    const r = rgb[best * 3], g = rgb[best * 3 + 1], b = rgb[best * 3 + 2];
    const [L, A, B] = rgbToOklab(r, g, b);
    colors.push({
      r, g, b,
      hex: rgbToHex(r, g, b),
      L, a: A, bb: B,
      weight: count[c] / n,
    });
  }

  return gradientOrder(colors);
}

const labDist = (p, q) => Math.hypot(p.L - q.L, p.a - q.a, p.bb - q.bb);

/**
 * Ordina i colori in modo che ognuno sia il più simile possibile al successivo
 * (percorso aperto di lunghezza minima in OKLab: vicino più prossimo + 2-opt),
 * poi orienta la sequenza dal chiaro allo scuro.
 */
export function gradientOrder(colors) {
  const n = colors.length;
  if (n < 3) return [...colors].sort((p, q) => q.L - p.L);

  // nearest neighbour a partire dal colore più chiaro
  const rest = [...colors].sort((p, q) => q.L - p.L);
  const path = [rest.shift()];
  while (rest.length) {
    const last = path[path.length - 1];
    let bi = 0;
    for (let i = 1; i < rest.length; i++) if (labDist(last, rest[i]) < labDist(last, rest[bi])) bi = i;
    path.push(rest.splice(bi, 1)[0]);
  }

  // 2-opt su percorso aperto (gli estremi possono cambiare)
  const d = (i, j) => (i < 0 || j >= n ? 0 : labDist(path[i], path[j]));
  let improved = true;
  for (let guard = 0; improved && guard < 100; guard++) {
    improved = false;
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        // inverte path[i..j]
        const before = d(i - 1, i) + d(j, j + 1);
        const after = d(i - 1, j) + d(i, j + 1);
        if (after < before - 1e-9) {
          path.splice(i, j - i + 1, ...path.slice(i, j + 1).reverse());
          improved = true;
        }
      }
    }
  }

  if (path[0].L < path[n - 1].L) path.reverse();
  return path;
}

const fromLinear = (c) => {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, v)) * 255);
};

export function oklabToRgb(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/**
 * Colore medio dell'area, calcolato in OKLab (percettivamente uniforme):
 * una media sui valori sRGB grezzi verrebbe più scura e spenta.
 * È una media vera, quindi può non coincidere con nessun pixel dell'immagine.
 */
export function averageColor(imageData, rect) {
  const s = samplePixels(imageData, rect);
  if (!s) return null;
  let L = 0, A = 0, B = 0;
  for (let i = 0; i < s.n; i++) {
    L += s.lab[i * 3];
    A += s.lab[i * 3 + 1];
    B += s.lab[i * 3 + 2];
  }
  L /= s.n; A /= s.n; B /= s.n;
  const [r, g, b] = oklabToRgb(L, A, B);
  return { r, g, b, hex: rgbToHex(r, g, b), L, a: A, bb: B };
}

// ---------------------------------------------------------------------------
// Regolazioni (righe della griglia di composizione), calcolate in OKLCH.

function oklabToLinear(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/**
 * OKLCH -> sRGB. Se il colore esce dalla gamma sRGB riduce il croma (a parità di
 * luminosità e tonalità) invece di tagliare i canali, che sposterebbe la tinta.
 */
export function lchToRgb(L, C, h) {
  L = Math.min(1, Math.max(0, L));
  const ca = Math.cos(h), sa = Math.sin(h);
  if (!inGamut(oklabToLinear(L, C * ca, C * sa))) {
    let lo = 0, hi = C;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklabToLinear(L, mid * ca, mid * sa))) lo = mid;
      else hi = mid;
    }
    C = lo;
  }
  const [r, g, b] = oklabToLinear(L, C * ca, C * sa).map(fromLinear);
  return { r, g, b, hex: rgbToHex(r, g, b), L, a: C * ca, bb: C * sa };
}

export const ADJUSTMENTS = [
  { key: 'brightness', label: 'Luminosità', min: -100, max: 100 },
  { key: 'contrast', label: 'Contrasto', min: -100, max: 100 },
  { key: 'saturation', label: 'Saturazione', min: -100, max: 100 },
  { key: 'hue', label: 'Tonalità', min: -180, max: 180, unit: '°' },
  { key: 'temperature', label: 'Temperatura', min: -100, max: 100, hint: 'freddo ↔ caldo' },
  { key: 'tint', label: 'Tinta', min: -100, max: 100, hint: 'verde ↔ magenta' },
];

export const defaultAdj = () => Object.fromEntries(ADJUSTMENTS.map((a) => [a.key, 0]));

/**
 * Applica le regolazioni di una riga a un colore (che ha L, a, bb in OKLab).
 * pivotL è la luminosità media della riga base: il contrasto allarga o
 * stringe le luminosità attorno a quel valore.
 */
export function adjustColor(c, adj, pivotL = 0.5) {
  let L = c.L;
  let a = c.a + adj.temperature * 0.0003 + adj.tint * 0.0008;
  let b = c.bb + adj.temperature * 0.0008;
  let C = Math.hypot(a, b);
  const h = Math.atan2(b, a) + (adj.hue * Math.PI) / 180;

  const s = adj.saturation / 100;
  C *= 1 + (s > 0 ? s * 1.5 : s);

  const br = adj.brightness / 100;
  L = br >= 0 ? L + (1 - L) * br : L * (1 + br);

  const ct = adj.contrast / 100;
  L = pivotL + (L - pivotL) * (ct >= 0 ? 1 + ct * 2 : 1 + ct);

  return lchToRgb(L, Math.max(0, C), h);
}

// ---------------------------------------------------------------------------
// Palette libere (create da zero, senza immagine): toni e armonie, in OKLCH.

/** Colore completo (r, g, b, hex, L, a, bb) da un HEX #rrggbb. */
export function colorFromHex(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [L, a, bb] = rgbToOklab(r, g, b);
  return { r, g, b, hex: rgbToHex(r, g, b), L, a, bb };
}

/** Normalizza un codice colore ("#abc", "AABBCC", "#aabbcc") in #rrggbb minuscolo, o null. */
export function normalizeHex(s) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s).trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return '#' + h.toLowerCase();
}

/** Tutti i codici HEX trovati in un testo (separati da spazi, virgole, a capo…). */
export function parseHexList(text) {
  const out = [];
  // senza "#" solo codici a 6 cifre, così parole come "add" non diventano colori
  for (const m of String(text).matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b|\b([0-9a-f]{6})\b/gi)) {
    const hex = normalizeHex(m[1] ?? m[2]);
    if (hex) out.push(hex);
  }
  return out;
}

const TONE_LMAX = 0.96;
const TONE_LMIN = 0.26;

/**
 * Scala di n toni di un colore, dal più chiaro al più scuro, con la stessa tonalità.
 * Il colore base è sempre uno dei toni (esatto), nella posizione che gli spetta per
 * luminosità; verso gli estremi il croma si riduce, come nelle scale dei design system.
 */
export function toneScale(hex, n) {
  const base = colorFromHex(hex);
  if (n <= 1) return [base];
  const L0 = base.L;
  const C0 = Math.hypot(base.a, base.bb);
  const h = Math.atan2(base.bb, base.a);
  let k = Math.round(((TONE_LMAX - L0) / (TONE_LMAX - TONE_LMIN)) * (n - 1));
  k = Math.min(n - 1, Math.max(0, k));
  const lMax = Math.max(TONE_LMAX, L0), lMin = Math.min(TONE_LMIN, L0);
  const tones = [];
  for (let i = 0; i < n; i++) {
    if (i === k) {
      tones.push(base);
      continue;
    }
    let L, C;
    if (i < k) {
      const t = (k - i) / k; // 1 = il più chiaro
      L = L0 + (lMax - L0) * t;
      C = C0 * (1 - 0.72 * t);
    } else {
      const t = (i - k) / (n - 1 - k); // 1 = il più scuro
      L = L0 + (lMin - L0) * t;
      C = C0 * (1 - 0.35 * t);
    }
    tones.push(lchToRgb(L, C, h));
  }
  return tones;
}

const TAU = Math.PI * 2;
const GOLDEN = 0.381966 * TAU; // angolo aureo: tonalità ben distribuite

/** Colore "piacevole" casuale: luminosità e croma in un intervallo medio. */
export function randomHex(rand = Math.random) {
  return lchToRgb(0.5 + rand() * 0.32, 0.07 + rand() * 0.11, rand() * TAU).hex;
}

/** Colore successivo a quelli dati: stessa luminosità e croma dell'ultimo, tonalità spostata dell'angolo aureo. */
export function nextHex(hexes) {
  if (!hexes.length) return randomHex();
  const c = colorFromHex(hexes[hexes.length - 1]);
  const C = Math.max(0.06, Math.hypot(c.a, c.bb));
  const L = Math.min(0.82, Math.max(0.45, c.L));
  return lchToRgb(L, C, Math.atan2(c.bb, c.a) + GOLDEN).hex;
}

export const HARMONIES = [
  { id: 'random', label: 'Casuale', count: true, base: false },
  { id: 'analogous', label: 'Analoghi', count: true, base: true },
  { id: 'monochrome', label: 'Monocromatica', count: true, base: true },
  { id: 'complementary', label: 'Complementari', base: true, n: 2 },
  { id: 'split', label: 'Complementari divisi', base: true, n: 3 },
  { id: 'triad', label: 'Triade', base: true, n: 3 },
  { id: 'tetrad', label: 'Tetrade', base: true, n: 4 },
];

/**
 * Colori di un'armonia a partire da un colore base (rotazioni della tonalità in OKLCH,
 * a parità di luminosità e croma). Il primo colore è sempre il base, tranne in "Casuale".
 */
export function harmony(id, baseHex, count = 5, rand = Math.random) {
  if (id === 'random') {
    const h0 = rand() * TAU;
    return Array.from({ length: count }, (_, i) => lchToRgb(0.48 + rand() * 0.36, 0.06 + rand() * 0.12, h0 + i * GOLDEN).hex);
  }
  const b = colorFromHex(baseHex);
  const L = b.L, C = Math.hypot(b.a, b.bb), h = Math.atan2(b.bb, b.a);
  const deg = (d) => (d * Math.PI) / 180;
  const rot = (...ds) => [baseHex, ...ds.map((d) => lchToRgb(L, C, h + deg(d)).hex)];
  switch (id) {
    case 'analogous': {
      // a ventaglio attorno al base: 0, +30, -30, +60, -60…
      const ds = [];
      for (let i = 1; ds.length < count - 1; i++) ds.push(Math.ceil(i / 2) * 30 * (i % 2 ? 1 : -1));
      return rot(...ds);
    }
    case 'monochrome': {
      // stessa tonalità, luminosità distribuite attorno al base
      const out = [baseHex];
      for (let i = 1; out.length < count; i++) {
        const step = Math.ceil(i / 2) * (0.6 / count) * (i % 2 ? 1 : -1);
        let l = L + step;
        if (l > 0.95 || l < 0.2) l = L - step;
        out.push(lchToRgb(Math.min(0.95, Math.max(0.2, l)), C * (1 - Math.abs(l - L) * 0.6), h).hex);
      }
      return out;
    }
    case 'complementary':
      return rot(180);
    case 'split':
      return rot(150, 210);
    case 'triad':
      return rot(120, 240);
    case 'tetrad':
      return rot(90, 180, 270);
    default:
      return [baseHex];
  }
}
