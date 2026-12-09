<script>
  // Mostra l'immagine e gestisce la selezione di aree rettangolari:
  // trascina sul vuoto per creare, trascina un'area per spostarla, gli angoli per ridimensionarla.
  let { src, imgW, imgH, areas = $bindable(), selectedId = $bindable(), onremove } = $props();

  let boxW = $state(0);
  let boxH = $state(0);
  let stageEl = $state();

  // dimensione visualizzata: l'immagine entra interamente nel box
  const scale = $derived(boxW && boxH ? Math.min(boxW / imgW, boxH / imgH) : 0);
  const dispW = $derived(imgW * scale);
  const dispH = $derived(imgH * scale);

  const LABEL_COLORS = ['#ff5d73', '#4cc9f0', '#ffd166', '#7bd88f', '#c77dff', '#ff9f1c', '#2ec4b6', '#f72585', '#a0c4ff', '#e9ff70'];
  let nextId = 1;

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

  function onStageDown(e) {
    if (e.button !== 0) return;
    const p = toImg(e);
    const id = nextId++;
    const used = new Set(areas.map((a) => a.color));
    const color = LABEL_COLORS.find((c) => !used.has(c)) ?? LABEL_COLORS[areas.length % LABEL_COLORS.length];
    drag = { mode: 'create', id, anchor: p };
    areas = [...areas, { id, color, x: Math.round(p.x), y: Math.round(p.y), w: 0, h: 0 }];
    selectedId = id;
    stageEl.setPointerCapture(e.pointerId);
  }

  function onAreaDown(e, area) {
    if (e.button !== 0) return;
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

<div class="box" bind:clientWidth={boxW} bind:clientHeight={boxH}>
  {#if scale}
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

<style>
  .box {
    position: absolute;
    inset: 24px;
    display: grid;
    place-items: center;
  }
  .stage {
    position: relative;
    cursor: crosshair;
    user-select: none;
    touch-action: none;
    box-shadow: 0 10px 40px rgb(0 0 0 / 0.45);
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
