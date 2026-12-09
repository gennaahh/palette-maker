<script>
  import ImageStage from './lib/ImageStage.svelte';
  import PaletteGrid from './lib/PaletteGrid.svelte';
  import { extractPalette, averageColor } from './lib/color.js';

  const MAX_SIDE = 1600; // l'immagine di lavoro viene ridotta per tenere l'analisi veloce

  let image = $state(null); // { src, w, h, data: ImageData, name }
  let areas = $state([]);
  let selectedId = $state(null);
  let rows = $state(6);
  let showHex = $state(true);
  let showAvg = $state(true);
  let dragOver = $state(false);
  let toast = $state(null);
  let fileInput;

  // cache per area+righe: durante il trascinamento si ricalcola solo l'area che cambia
  let cache = new Map();

  const columns = $derived.by(() => {
    if (!image) return [];
    return areas
      .filter((a) => a.w >= 2 && a.h >= 2)
      .map((area) => {
        const key = `${area.x},${area.y},${area.w},${area.h},${rows}`;
        let entry = cache.get(key);
        if (!entry) {
          entry = { colors: extractPalette(image.data, area, rows), avg: averageColor(image.data, area) };
          if (cache.size > 500) cache.clear();
          cache.set(key, entry);
        }
        return { area, ...entry };
      });
  });

  async function loadBlob(blob, name = 'immagine') {
    if (!blob || !blob.type.startsWith('image/')) return;
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      showToast('Impossibile leggere questa immagine');
      URL.revokeObjectURL(url);
      return;
    }
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k);
    const h = Math.round(img.naturalHeight * k);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    if (image) URL.revokeObjectURL(image.src);
    image = { src: url, w, h, data: ctx.getImageData(0, 0, w, h), name };
    areas = [];
    selectedId = null;
    cache = new Map();
  }

  function onFile(e) {
    const f = e.currentTarget.files?.[0];
    if (f) loadBlob(f, f.name);
    e.currentTarget.value = '';
  }

  function onDrop(e) {
    e.preventDefault();
    dragOver = false;
    const f = e.dataTransfer?.files?.[0];
    if (f) loadBlob(f, f.name);
  }

  function onPaste(e) {
    const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'));
    if (item) loadBlob(item.getAsFile(), 'dagli appunti');
  }

  function onKey(e) {
    if (e.target instanceof HTMLInputElement) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId != null) {
      e.preventDefault();
      removeArea(selectedId);
    } else if (e.key === 'Escape') {
      selectedId = null;
    }
  }

  function removeArea(id) {
    areas = areas.filter((a) => a.id !== id);
    if (selectedId === id) selectedId = null;
  }

  // immagine di esempio generata al volo, per provare senza caricare nulla
  function loadSample() {
    const w = 1200, h = 800;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    let gr = g.createLinearGradient(0, 0, 0, h * 0.6);
    gr.addColorStop(0, '#1b1f4b');
    gr.addColorStop(0.45, '#7b3f8c');
    gr.addColorStop(0.75, '#ef6f6c');
    gr.addColorStop(1, '#ffcf87');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    gr = g.createRadialGradient(820, 440, 10, 820, 440, 150);
    gr.addColorStop(0, '#fff6d5');
    gr.addColorStop(0.35, '#ffd36e');
    gr.addColorStop(1, 'rgba(255,160,80,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    gr = g.createLinearGradient(0, h * 0.58, 0, h);
    gr.addColorStop(0, '#2f6f8f');
    gr.addColorStop(1, '#0b2233');
    g.fillStyle = gr;
    g.fillRect(0, h * 0.58, w, h);
    const hill = (y0, amp, freq, color) => {
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 10) g.lineTo(x, y0 + Math.sin(x * freq) * amp + Math.sin(x * freq * 2.7) * amp * 0.4);
      g.lineTo(w, h);
      g.fillStyle = color;
      g.fill();
    };
    hill(560, 26, 0.006, '#3d2c4f');
    hill(640, 34, 0.004, '#1f4d3a');
    hill(720, 22, 0.009, '#17301f');
    c.toBlob((b) => loadBlob(b, 'esempio'), 'image/png');
  }

  async function copyHex(hex) {
    try {
      await navigator.clipboard.writeText(hex.toUpperCase());
      showToast(`Copiato ${hex.toUpperCase()}`);
    } catch {
      showToast(hex.toUpperCase());
    }
  }

  let toastTimer;
  function showToast(msg) {
    toast = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = null), 1600);
  }
</script>

<svelte:window onkeydown={onKey} onpaste={onPaste} />

<input bind:this={fileInput} type="file" accept="image/*" hidden onchange={onFile} />

<div class="app">
  <header>
    <div class="brand">
      <span class="logo"><i></i><i></i><i></i><i></i></span>
      Palette Maker
    </div>

    {#if image}
      <div class="controls">
        <label class="slider">
          <span>Colori per area</span>
          <input type="range" min="1" max="16" bind:value={rows} />
          <output>{rows}</output>
        </label>
        <label class="check">
          <input type="checkbox" bind:checked={showHex} />
          Mostra HEX
        </label>
        <label class="check">
          <input type="checkbox" bind:checked={showAvg} />
          Colore medio
        </label>
      </div>
      <div class="actions">
        {#if areas.length}
          <button class="ghost" onclick={() => { areas = []; selectedId = null; }}>Cancella aree</button>
        {/if}
        <button onclick={() => fileInput.click()}>Cambia immagine</button>
      </div>
    {/if}
  </header>

  {#if !image}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <main
      class="empty"
      class:over={dragOver}
      ondragover={(e) => { e.preventDefault(); dragOver = true; }}
      ondragleave={() => (dragOver = false)}
      ondrop={onDrop}
    >
      <div class="drop">
        <div class="step">Passo 1 · opzionale</div>
        <h1>Carica un'immagine</h1>
        <p>Trascinala qui, incollala con <kbd>Ctrl</kbd>+<kbd>V</kbd> oppure sceglila dal disco.</p>
        <div class="row">
          <button class="primary" onclick={() => fileInput.click()}>Scegli immagine…</button>
          <button class="ghost" onclick={loadSample}>Usa un'immagine di esempio</button>
        </div>
      </div>
    </main>
  {:else}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <main
      class="work"
      ondragover={(e) => e.preventDefault()}
      ondrop={onDrop}
    >
      <section class="canvas-pane">
        <ImageStage
          src={image.src}
          imgW={image.w}
          imgH={image.h}
          bind:areas
          bind:selectedId
          onremove={removeArea}
        />
        <div class="hint">
          Trascina sull'immagine per selezionare un'area · trascina un'area per spostarla · angoli per ridimensionare · <kbd>Canc</kbd> per eliminare
        </div>
      </section>

      <aside class="palette-pane">
        <div class="pane-title">
          Palette
          <span class="muted">{columns.length} {columns.length === 1 ? 'area' : 'aree'} × {rows} {rows === 1 ? 'colore' : 'colori'}</span>
        </div>
        <div class="grid-wrap">
          {#if columns.length}
            <PaletteGrid {columns} {rows} src={image.src} imgW={image.w} imgH={image.h} bind:selectedId {showHex} {showAvg} oncopy={copyHex} />
          {:else}
            <div class="placeholder">
              Seleziona una o più aree sull'immagine:<br />per ognuna comparirà qui una colonna di colori, dal più chiaro al più scuro.
            </div>
          {/if}
        </div>
      </aside>
    </main>
  {/if}

  {#if toast}
    <div class="toast">{toast}</div>
  {/if}
</div>

<style>
  .app {
    height: 100vh;
    display: flex;
    flex-direction: column;
  }
  header {
    height: 56px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 32px;
    padding: 0 20px;
    border-bottom: 1px solid var(--line);
    background: var(--panel);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 650;
    letter-spacing: -0.01em;
  }
  .logo {
    display: grid;
    grid-template-columns: 1fr 1fr;
    width: 20px;
    height: 20px;
    border-radius: 5px;
    overflow: hidden;
  }
  .logo i:nth-child(1) { background: #e76f51; }
  .logo i:nth-child(2) { background: #f4a261; }
  .logo i:nth-child(3) { background: #2a9d8f; }
  .logo i:nth-child(4) { background: #264653; }
  .controls {
    display: flex;
    align-items: center;
    gap: 24px;
  }
  .slider {
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--muted);
  }
  .slider input {
    width: 200px;
  }
  .slider output {
    min-width: 22px;
    color: var(--text);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    cursor: pointer;
  }
  .actions {
    margin-left: auto;
    display: flex;
    gap: 8px;
  }

  main {
    flex: 1;
    min-height: 0;
  }
  .empty {
    display: grid;
    place-items: center;
    padding: 40px;
  }
  .drop {
    width: min(620px, 100%);
    padding: 56px 48px;
    border: 2px dashed var(--line-strong);
    border-radius: 16px;
    text-align: center;
    transition: border-color 0.15s, background 0.15s;
  }
  .empty.over .drop {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  .step {
    color: var(--accent);
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  h1 {
    margin: 8px 0 10px;
    font-size: 28px;
    letter-spacing: -0.02em;
  }
  .drop p {
    color: var(--muted);
    margin: 0 0 28px;
  }
  .row {
    display: flex;
    justify-content: center;
    gap: 10px;
  }

  .work {
    display: flex;
  }
  .canvas-pane {
    flex: 1;
    min-width: 0;
    position: relative;
    background:
      repeating-conic-gradient(#1a1b20 0 25%, #16171b 0 50%) 0 0 / 24px 24px;
  }
  .hint {
    position: absolute;
    left: 50%;
    bottom: 10px;
    transform: translateX(-50%);
    font-size: 12px;
    color: var(--muted);
    background: rgb(15 16 19 / 0.85);
    padding: 5px 12px;
    border-radius: 999px;
    white-space: nowrap;
    pointer-events: none;
  }
  .palette-pane {
    width: 44%;
    min-width: 360px;
    max-width: 900px;
    display: flex;
    flex-direction: column;
    border-left: 1px solid var(--line);
    background: var(--panel);
  }
  .pane-title {
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 14px 20px;
    font-weight: 600;
  }
  .muted {
    color: var(--muted);
    font-weight: 400;
    font-size: 13px;
  }
  .grid-wrap {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 4px 20px 20px;
  }
  .placeholder {
    height: 100%;
    display: grid;
    place-items: center;
    text-align: center;
    color: var(--muted);
    line-height: 1.6;
    border: 1px dashed var(--line-strong);
    border-radius: 12px;
    padding: 24px;
  }

  .toast {
    position: fixed;
    bottom: 24px;
    right: 24px;
    padding: 10px 16px;
    border-radius: 8px;
    background: #f1f1f3;
    color: #111;
    font-weight: 500;
    box-shadow: 0 8px 30px rgb(0 0 0 / 0.4);
  }
</style>
