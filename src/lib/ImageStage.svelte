<script>
  // Mostra l'immagine e gestisce la selezione di aree rettangolari:
  // trascina sul vuoto per creare, trascina un'area per spostarla, gli angoli per ridimensionarla.
  // Zoom: 1 = l'immagine entra interamente nella sezione. Ctrl/⌘ + rotellina zooma sul cursore;
  // quando è ingrandita ci si sposta con la rotellina, le barre, Spazio + trascina o il tasto centrale.
  import { onMount, tick } from 'svelte';

  let { src, imgW, imgH, areas = $bindable(), selectedId = $bindable(), onremove, newId, zoom = $bindable(1) } = $props();

  const PAD = 24;
  const ZMIN = 1;
  const ZMAX = 8;

  let frameW = $state(0);
  let frameH = $state(0);
  let boxEl = $state();
  let stageEl = $state();

  // scala "adatta": misurata sul contenitore esterno, così le barre di scorrimento non la fanno oscillare
  const fit = $derived(frameW && frameH ? Math.min((frameW - PAD * 2) / imgW, (frameH - PAD * 2) / imgH) : 0);
  const scale = $derived(fit * zoom);
  const dispW = $derived(Math.floor(imgW * scale));
  const dispH = $derived(Math.floor(imgH * scale));

  /** Cambia zoom tenendo fermo il punto dell'immagine sotto (cx, cy); di default il centro della vista. */
  async function setZoom(z, cx, cy) {
    z = clamp(z, ZMIN, ZMAX);
    if (!boxEl || !stageEl || z === zoom) return;
    const r = boxEl.getBoundingClientRect();
    if (cx == null) {
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
    }
    const s = stageEl.getBoundingClientRect();
    const fx = (cx - s.left) / s.width;
    const fy = (cy - s.top) / s.height;
    zoom = z;
    await tick();
    const s2 = stageEl.getBoundingClientRect();
    boxEl.scrollLeft += s2.left + fx * s2.width - cx;
    boxEl.scrollTop += s2.top + fy * s2.height - cy;
  }

  // lo slider lavora in scala logaritmica: ogni tratto raddoppia lo zoom
  const zoomLog = $derived(Math.log2(zoom));

  function onWheel(e) {
    if (!(e.ctrlKey || e.metaKey)) return; // senza modificatore: scorrimento normale
    e.preventDefault();
    setZoom(zoom * Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY);
  }

  onMount(() => {
    // listener non passivo, necessario per bloccare lo zoom della pagina del browser
    boxEl.addEventListener('wheel', onWheel, { passive: false });
    // tornando su questa vista con uno zoom già attivo, si riparte dal centro
    requestAnimationFrame(() => {
      boxEl.scrollLeft = (boxEl.scrollWidth - boxEl.clientWidth) / 2;
      boxEl.scrollTop = (boxEl.scrollHeight - boxEl.clientHeight) / 2;
    });
    return () => boxEl.removeEventListener('wheel', onWheel);
  });

  // Spazio tenuto premuto: trascinando si sposta la vista invece di selezionare
  let spaceHeld = $state(false);
  let panning = $state(false);
  function onKeyDown(e) {
    if (e.code === 'Space' && !e.repeat && e.target === document.body) {
      e.preventDefault();
      spaceHeld = true;
    }
  }
  function onKeyUp(e) {
    if (e.code === 'Space') spaceHeld = false;
  }

  const LABEL_COLORS = ['#ff5d73', '#4cc9f0', '#ffd166', '#7bd88f', '#c77dff', '#ff9f1c', '#2ec4b6', '#f72585', '#a0c4ff', '#e9ff70'];

  let drag = null; // { mode: 'create'|'move'|'resize', id, start, orig, anchor }

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function toImg(e) {
    const r = stageEl.getBoundingClientRect();
    return {
      x: clamp(((e.clientX - r.left) / r.width) * imgW, 0, imgW),
      y: clamp(((e.clientY - r.top) / r.height) * imgH, 0, imgH),
    };
  }

  function normRect(a, b) {
    return {
      x: Math.round(Math.min(a.x, b.x)),
      y: Math.round(Math.min(a.y, b.y)),
      w: Math.round(Math.abs(a.x - b.x)),
      h: Math.round(Math.abs(a.y - b.y)),
    };
  }

  function update(id, patch) {
    areas = areas.map((a) => (a.id === id ? { ...a, ...patch } : a));
  }

  function startPan(e) {
    e.preventDefault();
    panning = true;
    const sx = e.clientX, sy = e.clientY, sl = boxEl.scrollLeft, st = boxEl.scrollTop;
    const move = (ev) => {
      boxEl.scrollLeft = sl - (ev.clientX - sx);
      boxEl.scrollTop = st - (ev.clientY - sy);
    };
    const up = () => {
      panning = false;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function onBoxDown(e) {
    if (e.button === 1 || (e.button === 0 && spaceHeld)) startPan(e);
  }

  function onStageDown(e) {
    if (e.button !== 0 || spaceHeld) return;
    const p = toImg(e);
    const id = newId();
    const used = new Set(areas.map((a) => a.color));
    const color = LABEL_COLORS.find((c) => !used.has(c)) ?? LABEL_COLORS[areas.length % LABEL_COLORS.length];
    drag = { mode: 'create', id, anchor: p };
    areas = [...areas, { id, color, x: Math.round(p.x), y: Math.round(p.y), w: 0, h: 0 }];
    selectedId = id;
    stageEl.setPointerCapture(e.pointerId);
  }

  function onAreaDown(e, area) {
    if (e.button !== 0 || spaceHeld) return;
    e.stopPropagation();
    selectedId = area.id;
    drag = { mode: 'move', id: area.id, start: toImg(e), orig: { ...area } };
    stageEl.setPointerCapture(e.pointerId);
  }

  function onHandleDown(e, area, corner) {
    if (e.button !== 0) return;
    e.stopPropagation();
    selectedId = area.id;
    // l'angolo opposto resta fisso
    const anchor = {
      x: corner.includes('l') ? area.x + area.w : area.x,
      y: corner.includes('t') ? area.y + area.h : area.y,
    };
    drag = { mode: 'resize', id: area.id, anchor };
    stageEl.setPointerCapture(e.pointerId);
  }

  function onMove(e) {
    if (!drag) return;
    const p = toImg(e);
    if (drag.mode === 'create' || drag.mode === 'resize') {
      update(drag.id, normRect(drag.anchor, p));
    } else if (drag.mode === 'move') {
      const o = drag.orig;
      update(drag.id, {
        x: Math.round(clamp(o.x + p.x - drag.start.x, 0, imgW - o.w)),
        y: Math.round(clamp(o.y + p.y - drag.start.y, 0, imgH - o.h)),
      });
    }
  }

  function onUp() {
    if (!drag) return;
    const a = areas.find((x) => x.id === drag.id);
    // un semplice click (o un'area minuscola) non crea nulla
    const minSize = 6 / scale;
    if (a && (a.w < minSize || a.h < minSize)) {
      if (drag.mode === 'create') {
        areas = areas.filter((x) => x.id !== a.id);
        selectedId = null;
      }
    }
    drag = null;
  }

  const pct = (v, tot) => `${(v / tot) * 100}%`;
</script>

<svelte:window onkeydown={onKeyDown} onkeyup={onKeyUp} onblur={() => (spaceHeld = false)} />

<div class="frame" bind:clientWidth={frameW} bind:clientHeight={frameH}>
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="box"
  class:pan={spaceHeld}
  class:panning
  bind:this={boxEl}
  onpointerdowncapture={onBoxDown}
>
  <div class="pad" style:padding="{PAD}px">
  {#if scale > 0}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="stage"
      bind:this={stageEl}
      style:width="{dispW}px"
      style:height="{dispH}px"
      onpointerdown={onStageDown}
      onpointermove={onMove}
      onpointerup={onUp}
      onpointercancel={onUp}
    >
      <img {src} alt="" draggable="false" />

      {#each areas as area, i (area.id)}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="area"
          class:selected={area.id === selectedId}
          style:--c={area.color}
          style:left={pct(area.x, imgW)}
          style:top={pct(area.y, imgH)}
          style:width={pct(area.w, imgW)}
          style:height={pct(area.h, imgH)}
          onpointerdown={(e) => onAreaDown(e, area)}
        >
          <span class="tag">
            {i + 1}
            <button
              class="del"
              title="Rimuovi area"
              onpointerdown={(e) => e.stopPropagation()}
              onclick={() => onremove(area.id)}>×</button
            >
          </span>
          {#if area.id === selectedId}
            {#each ['tl', 'tr', 'bl', 'br'] as corner}
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <span class="handle {corner}" onpointerdown={(e) => onHandleDown(e, area, corner)}></span>
            {/each}
          {/if}
        </div>
      {/each}
    </div>
  {/if}
  </div>
</div>

<div class="zoombar">
  <button class="zbtn" title="Riduci" aria-label="Riduci zoom" disabled={zoom <= ZMIN} onclick={() => setZoom(zoom / 1.25)}>−</button>
  <input
    type="range"
    min="0"
    max={Math.log2(ZMAX)}
    step="0.01"
    value={zoomLog}
    aria-label="Zoom immagine"
    oninput={(e) => setZoom(2 ** +e.currentTarget.value)}
  />
  <button class="zbtn" title="Ingrandisci" aria-label="Aumenta zoom" disabled={zoom >= ZMAX} onclick={() => setZoom(zoom * 1.25)}>+</button>
  <span class="zval">{Math.round(zoom * 100)}%</span>
  <button class="zfit" title="Adatta l'immagine alla sezione" disabled={zoom === 1} onclick={() => setZoom(1)}>Adatta</button>
</div>
</div>

<style>
  .frame {
    position: absolute;
    inset: 0;
  }
  .box {
    position: absolute;
    inset: 0;
    overflow: auto;
  }
  .pad {
    min-width: 100%;
    min-height: 100%;
    width: max-content;
    display: grid;
    place-items: center;
  }
  .box.pan,
  .box.pan .stage,
  .box.pan .area {
    cursor: grab;
  }
  .box.panning,
  .box.panning .stage,
  .box.panning .area {
    cursor: grabbing;
  }
  .zoombar {
    position: absolute;
    top: 12px;
    right: 12px;
    z-index: 3;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 6px;
    border-radius: 10px;
    background: var(--overlay);
    border: 1px solid var(--line);
    box-shadow: 0 4px 16px var(--shadow);
    font-size: 12px;
    color: var(--muted);
  }
  .zoombar input {
    width: 120px;
    margin: 0;
  }
  .zbtn,
  .zfit {
    all: unset;
    cursor: pointer;
    border-radius: 6px;
    color: var(--text);
    text-align: center;
  }
  .zbtn {
    width: 22px;
    height: 22px;
    line-height: 22px;
    font-size: 15px;
  }
  .zfit {
    padding: 3px 8px;
  }
  .zbtn:hover,
  .zfit:hover {
    background: var(--btn-hover);
  }
  .zbtn:disabled,
  .zfit:disabled {
    opacity: 0.35;
    cursor: default;
    background: none;
  }
  .zval {
    min-width: 38px;
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: var(--text);
  }
  .stage {
    position: relative;
    cursor: crosshair;
    user-select: none;
    touch-action: none;
    box-shadow: 0 10px 40px var(--shadow);
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .area {
    position: absolute;
    border: 2px solid var(--c);
    background: color-mix(in srgb, var(--c) 10%, transparent);
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.5);
    cursor: move;
  }
  .area.selected {
    background: color-mix(in srgb, var(--c) 18%, transparent);
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.6), 0 0 0 4px color-mix(in srgb, var(--c) 35%, transparent);
    z-index: 1;
  }
  .tag {
    position: absolute;
    top: -2px;
    left: -2px;
    transform: translateY(-100%);
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 1px 4px 1px 7px;
    background: var(--c);
    color: #111;
    font: 600 12px/18px var(--font);
    border-radius: 4px 4px 0 0;
    white-space: nowrap;
  }
  .del {
    all: unset;
    cursor: pointer;
    width: 16px;
    text-align: center;
    border-radius: 3px;
    font-size: 14px;
    line-height: 16px;
  }
  .del:hover {
    background: rgb(0 0 0 / 0.2);
  }
  .handle {
    position: absolute;
    width: 10px;
    height: 10px;
    background: #fff;
    border: 2px solid var(--c);
    border-radius: 2px;
  }
  .tl { left: -6px; top: -6px; cursor: nwse-resize; }
  .br { right: -6px; bottom: -6px; cursor: nwse-resize; }
  .tr { right: -6px; top: -6px; cursor: nesw-resize; }
  .bl { left: -6px; bottom: -6px; cursor: nesw-resize; }
</style>
