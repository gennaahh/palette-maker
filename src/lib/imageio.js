// Preparazione delle immagini: ridimensionamento, compressione per lo storage, miniature.
//
// L'immagine viene salvata compressa (WebP, o JPEG dove WebP non è disponibile) alla
// risoluzione di lavoro, come Blob in IndexedDB. Anche al primo caricamento l'analisi dei
// colori usa la versione compressa, così le palette restano identiche riaprendo il progetto.

const MAX_SIDE = 1600;
const QUALITY = 0.92;
const THUMB_W = 160;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const toBlob = (c, type, q) => new Promise((resolve) => c.toBlob(resolve, type, q));

async function encode(c) {
  const webp = await toBlob(c, 'image/webp', QUALITY);
  if (webp && webp.type === 'image/webp') return webp;
  return toBlob(c, 'image/jpeg', QUALITY);
}

async function decode(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

function thumbnail(img) {
  const w = Math.min(THUMB_W, img.naturalWidth);
  const h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * w));
  const c = canvas(w, h);
  c.getContext('2d').drawImage(img, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.7);
}

/** Da Blob salvato (già compresso) a oggetto immagine dell'app. */
export async function imageFromStored(blob, name = 'immagine', thumb = null) {
  const src = URL.createObjectURL(blob);
  let img;
  try {
    img = await decode(src);
  } catch (e) {
    URL.revokeObjectURL(src);
    throw e;
  }
  const w = img.naturalWidth, h = img.naturalHeight;
  const ctx = canvas(w, h).getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return { src, w, h, data: ctx.getImageData(0, 0, w, h), name, blob, thumb: thumb ?? thumbnail(img) };
}

/** Da file o blob caricato dall'utente a oggetto immagine dell'app (già pronto da salvare). */
export async function imageFromBlob(file, name = 'immagine') {
  const url = URL.createObjectURL(file);
  let img;
  try {
    img = await decode(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const c = canvas(Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return imageFromStored(await encode(c), name);
}

/** Solo la miniatura di un Blob salvato (per le importazioni). */
export async function thumbFromStored(blob) {
  const src = URL.createObjectURL(blob);
  try {
    return thumbnail(await decode(src));
  } finally {
    URL.revokeObjectURL(src);
  }
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl) {
  return (await fetch(dataUrl)).blob();
}
