<script>
  // Griglia: una colonna per area, colori ordinati a gradiente dal più chiaro al più scuro.
  // Clic su un colore: lo seleziona per la griglia di composizione. Icona: copia HEX.
  import { app } from './state.svelte.js';
  import Swatch from './Swatch.svelte';

  let { oncopy } = $props();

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

<div class="grid" style:--rows={app.rows}>
  {#each app.columns as col, i (col.area.id)}
    <div class="col" class:selected={col.area.id === app.selectedAreaId} style:--c={col.area.color}>
      <button class="head" onclick={() => (app.selectedAreaId = col.area.id)} title="Seleziona area {i + 1}">
        <span class="num">{i + 1}</span>
        <span class="thumb" style={thumbStyle(col.area)}></span>
      </button>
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
  .col {
    width: 104px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex-shrink: 0;
  }
  .head {
    all: unset;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 3px;
    padding: 4px;
    border-radius: 8px;
    border: 1px solid transparent;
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
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08);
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
  /* griglia unita: solo gli angoli esterni sono arrotondati */
  .col:first-child :is(.swatches, .avg) {
    border-radius: 8px 0 0 8px;
  }
  .col:last-child :is(.swatches, .avg) {
    border-radius: 0 8px 8px 0;
  }
  .col:first-child:last-child :is(.swatches, .avg) {
    border-radius: 8px;
  }
</style>
