<script>
  // Griglia: una colonna per area, colori ordinati a gradiente dal più chiaro al più scuro.
  // Clic su un colore: lo seleziona per la griglia di composizione. Icona: copia HEX.
  // I pulsanti sopra le colonne e a sinistra delle righe selezionano un'intera colonna o riga.
  import { app } from './state.svelte.js';
  import Swatch from './Swatch.svelte';

  let { oncopy } = $props();

  // gruppi selezionabili in blocco
  const colItems = (col) => col.colors.map((color) => ({ color, area: col.area }));
  const rowItems = (j) => app.columns.filter((col) => col.colors[j]).map((col) => ({ color: col.colors[j], area: col.area }));
  const avgItems = () => app.columns.filter((col) => col.avg).map((col) => ({ color: col.avg, area: col.area, kind: 'avg' }));
  const nRows = $derived(Math.max(0, ...app.columns.map((c) => c.colors.length)));

  const STATE_TITLE = { all: 'clic per togliere dalla composizione', some: 'clic per aggiungere i mancanti', none: 'clic per aggiungere alla composizione' };

  // anteprima ritagliata dell'area, via background-image
  function thumbStyle(a) {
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
  <!-- colonna di pulsanti per selezionare intere righe -->
  <div class="rowsel">
    <div class="head-spacer"></div>
    <div class="swatches">
      {#each { length: app.rows } as _, j}
        <div class="rowcell">
          {#if j < nRows}{@render pickAll(rowItems(j), `Riga ${j + 1}`, 'row')}{/if}
        </div>
      {/each}
    </div>
    {#if app.showAvg && app.columns.some((c) => c.avg)}
      <div class="avg rowcell">{@render pickAll(avgItems(), 'Riga dei colori medi', 'row')}</div>
    {/if}
  </div>
  {#each app.columns as col, i (col.area.id)}
    <div class="col" class:selected={col.area.id === app.selectedAreaId} style:--c={col.area.color}>
      <div class="head">
        <button class="area-btn" onclick={() => (app.selectedAreaId = col.area.id)} title="Seleziona area {i + 1}">
          <span class="num">{i + 1}</span>
          <span class="thumb" style={thumbStyle(col.area)}></span>
        </button>
        {@render pickAll(colItems(col), `Colonna ${i + 1}`)}
      </div>
      <div class="swatches">
        {#each col.colors as c}
          <Swatch
            color={c}
            picked={app.pickKeys.has(`${col.area.id}|palette|${c.hex}`)}
            showHex={app.showHex}
            title="{c.hex.toUpperCase()} · {Math.round(c.weight * 100)}% dell'area — clic per selezionare"
            onpick={() => app.togglePick(c, col.area)}
            {oncopy}
          />
        {/each}
      </div>
      {#if app.showAvg && col.avg}
        <div class="avg">
          <Swatch
            color={col.avg}
            label="Media"
            picked={app.pickKeys.has(`${col.area.id}|avg|${col.avg.hex}`)}
            showHex={app.showHex}
            title="Colore medio area {i + 1}: {col.avg.hex.toUpperCase()} — clic per selezionare"
            onpick={() => app.togglePick(col.avg, col.area, 'avg')}
            {oncopy}
          />
        </div>
      {/if}
    </div>
  {/each}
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
  /* griglia unita: solo gli angoli esterni sono arrotondati */
  .rowsel + .col :is(.swatches, .avg) {
    border-radius: 8px 0 0 8px;
  }
  .col:last-child :is(.swatches, .avg) {
    border-radius: 0 8px 8px 0;
  }
  .rowsel + .col:last-child :is(.swatches, .avg) {
    border-radius: 8px;
  }
</style>
