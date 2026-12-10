<script>
  // Grid: one column per area, colors sorted as a gradient from lightest to darkest.
  // Click a color: selects it for the composition grid. Icon: copy HEX.
  // The buttons above the columns and left of the rows select a whole column or row.
  import { app } from './state.svelte.js';
  import Swatch from './Swatch.svelte';

  let { oncopy } = $props();

  // groups selectable in one go
  const colItems = (col) => col.colors.map((color) => ({ color, area: col.area }));
  const rowItems = (j) => app.columns.filter((col) => col.colors[j]).map((col) => ({ color: col.colors[j], area: col.area }));
  const avgItems = () => app.columns.filter((col) => col.avg).map((col) => ({ color: col.avg, area: col.area, kind: 'avg' }));
  const nRows = $derived(Math.max(0, ...app.columns.map((c) => c.colors.length)));

  // free palette: the columns are the base colors, reorderable by dragging the header
  const free = $derived(app.isFree);
  const AVG_LABEL = $derived(free ? 'Base' : 'Average');
  let dragId = $state(null);
  let overId = $state(null);

  const STATE_TITLE = { all: 'click to remove from the composition', some: 'click to add the missing ones', none: 'click to add to the composition' };

  // cropped preview of the area, via background-image
  function thumbStyle(a) {
    if (!app.image) return '';
    const { w: imgW, h: imgH, src } = app.image;
    const sx = a.w ? imgW / a.w : 1;
    const sy = a.h ? imgH / a.h : 1;
    const px = imgW - a.w ? (a.x / (imgW - a.w)) * 100 : 0;
    const py = imgH - a.h ? (a.y / (imgH - a.h)) * 100 : 0;
    return `background-image:url("${src}");background-size:${sx * 100}% ${sy * 100}%;background-position:${px}% ${py}%`;
  }
</script>

{#snippet pickAll(items, title, cls = '')}
  {@const st = app.groupState(items)}
  <button class="pickall {cls} {st}" onclick={() => app.togglePickGroup(items)} title="{title} — {STATE_TITLE[st]}" aria-label={title} aria-pressed={st === 'all'}>
    <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
      {#if st === 'all'}
        <path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
      {:else if st === 'some'}
        <path d="M3 6h6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
      {:else}
        <path d="M6 2.8v6.4M2.8 6h6.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      {/if}
    </svg>
  </button>
{/snippet}

<div class="grid" style:--rows={app.rows}>
  <!-- column of buttons to select whole rows -->
  <div class="rowsel">
    <div class="head-spacer"></div>
    <div class="swatches">
      {#each { length: app.rows } as _, j}
        <div class="rowcell">
          {#if j < nRows}{@render pickAll(rowItems(j), `Row ${j + 1}`, 'row')}{/if}
        </div>
      {/each}
    </div>
    {#if app.showAvg && app.columns.some((c) => c.avg)}
      <div class="avg rowcell">{@render pickAll(avgItems(), free ? 'Base colors row' : 'Average colors row', 'row')}</div>
    {/if}
  </div>
  {#each app.columns as col, i (col.area.id)}
    <div
      class="col"
      class:selected={col.area.id === app.selectedAreaId}
      class:over={free && overId === col.area.id && dragId !== col.area.id}
      style:--c={col.area.color}
    >
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="head"
        draggable={free}
        ondragstart={(e) => { dragId = col.area.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-base', String(col.area.id)); }}
        ondragover={(e) => { if (dragId != null) { e.preventDefault(); overId = col.area.id; } }}
        ondragleave={() => overId === col.area.id && (overId = null)}
        ondrop={(e) => { e.preventDefault(); if (dragId != null) app.moveBase(dragId, col.area.id); dragId = overId = null; }}
        ondragend={() => (dragId = overId = null)}
      >
        {#if free}
          <button class="area-btn" onclick={() => (app.selectedAreaId = col.area.id)} title="Color {i + 1}: {col.area.color.toUpperCase()} — drag to move it">
            <span class="num">{i + 1}</span>
          </button>
          <label class="base" title="Change color {i + 1} ({col.area.color.toUpperCase()})" style:background={col.area.color}>
            <input
              type="color"
              value={col.area.color}
              oninput={(e) => app.setBase(col.area.id, e.currentTarget.value)}
              onfocus={() => (app.selectedAreaId = col.area.id)}
              aria-label="Color {i + 1}"
            />
            <button
              class="remove"
              title="Remove color {i + 1}"
              aria-label="Remove color {i + 1}"
              onclick={(e) => { e.preventDefault(); e.stopPropagation(); app.removeArea(col.area.id); }}
            >×</button>
          </label>
        {:else}
          <button class="area-btn" onclick={() => (app.selectedAreaId = col.area.id)} title="Select area {i + 1}">
            <span class="num">{i + 1}</span>
            <span class="thumb" style={thumbStyle(col.area)}></span>
          </button>
        {/if}
        {@render pickAll(colItems(col), `Column ${i + 1}`)}
      </div>
      <div class="swatches">
        {#each col.colors as c, j}
          <Swatch
            color={c}
            picked={app.pickKeys.has(`${col.area.id}|palette|${c.hex}`)}
            showHex={app.showHex}
            title={free ? `${c.hex.toUpperCase()} · tone ${j + 1} of ${col.colors.length} — click to select` : `${c.hex.toUpperCase()} · ${Math.round(c.weight * 100)}% of the area — click to select`}
            onpick={() => app.togglePick(c, col.area)}
            {oncopy}
          />
        {/each}
      </div>
      {#if app.showAvg && col.avg}
        <div class="avg">
          <Swatch
            color={col.avg}
            label={AVG_LABEL}
            picked={app.pickKeys.has(`${col.area.id}|avg|${col.avg.hex}`)}
            showHex={app.showHex}
            title="{free ? `Base color ${i + 1}` : `Average color of area ${i + 1}`}: {col.avg.hex.toUpperCase()} — click to select"
            onpick={() => app.togglePick(col.avg, col.area, 'avg')}
            {oncopy}
          />
        </div>
      {/if}
    </div>
  {/each}
  {#if free}
    <div class="add-col">
      <div class="head-spacer"></div>
      <button class="add" onclick={() => app.addBase()} title="Add a color (matches the last one; then change it with the picker)">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
        Color
      </button>
    </div>
  {/if}
</div>

<style>
  .grid {
    display: flex;
    min-height: 100%;
    min-width: max-content;
  }
  .rowsel {
    width: 26px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex-shrink: 0;
    margin-right: 4px;
  }
  .head-spacer {
    height: 44px;
    flex-shrink: 0;
  }
  .rowsel .swatches {
    overflow: visible;
  }
  .rowcell {
    display: grid;
    place-items: center;
  }
  .pickall {
    all: unset;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 5px;
    border: 1px solid var(--line-strong);
    color: var(--muted);
    cursor: pointer;
    opacity: 0.55;
    transition: opacity 0.12s;
  }
  .grid:hover .pickall,
  .pickall.some,
  .pickall.all,
  .pickall:focus-visible {
    opacity: 1;
  }
  .pickall:hover {
    color: var(--text);
    border-color: var(--text);
    background: var(--hover);
  }
  .pickall.some {
    color: var(--text);
    border-color: var(--accent);
  }
  .pickall.all {
    color: var(--on-accent);
    background: var(--accent);
    border-color: var(--accent);
  }
  .pickall:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .col {
    width: 104px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex-shrink: 0;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 44px;
    box-sizing: border-box;
    margin: 0 3px;
    padding: 4px;
    border-radius: 8px;
    border: 1px solid transparent;
  }
  .area-btn {
    all: unset;
    cursor: pointer;
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .col.selected .head {
    border-color: var(--c);
    background: color-mix(in srgb, var(--c) 12%, transparent);
  }
  .col.over .head {
    box-shadow: inset 2px 0 0 var(--accent);
  }
  .head[draggable='true'] {
    cursor: grab;
  }
  .base {
    position: relative;
    flex: 1;
    min-width: 0;
    height: 34px;
    border-radius: 5px;
    box-shadow: inset 0 0 0 1px var(--line);
    cursor: pointer;
  }
  .base input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
    padding: 0;
    border: 0;
  }
  .base:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .remove {
    all: unset;
    position: absolute;
    top: -6px;
    right: -6px;
    width: 16px;
    height: 16px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--panel);
    box-shadow: 0 0 0 1px var(--line-strong);
    color: var(--muted);
    font-size: 13px;
    line-height: 1;
    cursor: pointer;
    opacity: 0;
  }
  .head:hover .remove,
  .remove:focus-visible {
    opacity: 1;
  }
  .remove:hover {
    color: var(--text);
  }
  .add-col {
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex-shrink: 0;
    margin-left: 10px;
  }
  .add-col .head-spacer {
    height: 44px;
  }
  .add {
    flex: 1;
    min-height: 120px;
    width: 72px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border: 1px dashed var(--line-strong);
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font-size: 12px;
  }
  .add:hover {
    color: var(--text);
    border-color: var(--accent);
    background: var(--hover);
  }
  .num {
    width: 22px;
    height: 22px;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    border-radius: 5px;
    background: var(--c);
    color: #111;
    font-weight: 600;
    font-size: 12px;
  }
  .thumb {
    flex: 1;
    height: 34px;
    border-radius: 5px;
    background-repeat: no-repeat;
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .swatches {
    flex: 1;
    display: grid;
    grid-template-rows: repeat(var(--rows), minmax(26px, 1fr));
    overflow: hidden;
  }
  .avg {
    height: 52px;
    flex-shrink: 0;
    display: flex;
    overflow: hidden;
  }
  .rowsel .avg {
    align-items: center;
    justify-content: center;
    overflow: visible;
  }
  /* joined grid: only the outer corners are rounded */
  .rowsel + .col :is(.swatches, .avg) {
    border-radius: 8px 0 0 8px;
  }
  .col:is(:last-child, :has(+ .add-col)) :is(.swatches, .avg) {
    border-radius: 0 8px 8px 0;
  }
  .rowsel + .col:is(:last-child, :has(+ .add-col)) :is(.swatches, .avg) {
    border-radius: 8px;
  }
</style>
