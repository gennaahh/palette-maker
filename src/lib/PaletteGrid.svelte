<script>
  // Griglia: una colonna per area, colori ordinati dal più chiaro al più scuro.
  let { columns, rows, src, imgW, imgH, selectedId = $bindable(), showHex, showAvg, oncopy } = $props();

  // anteprima ritagliata dell'area, via background-image
  function thumbStyle(a) {
    const sx = a.w ? imgW / a.w : 1;
    const sy = a.h ? imgH / a.h : 1;
    const px = imgW - a.w ? (a.x / (imgW - a.w)) * 100 : 0;
    const py = imgH - a.h ? (a.y / (imgH - a.h)) * 100 : 0;
    return `background-image:url("${src}");background-size:${sx * 100}% ${sy * 100}%;background-position:${px}% ${py}%`;
  }
</script>

<div class="grid" style:--rows={rows}>
  {#each columns as col, i (col.area.id)}
    <div class="col" class:selected={col.area.id === selectedId} style:--c={col.area.color}>
      <button class="head" onclick={() => (selectedId = col.area.id)} title="Seleziona area {i + 1}">
        <span class="num">{i + 1}</span>
        <span class="thumb" style={thumbStyle(col.area)}></span>
      </button>
      <div class="swatches">
        {#each col.colors as c}
          <button
            class="sw"
            class:light={c.L > 0.68}
            style:background={c.hex}
            title="{c.hex.toUpperCase()} · {Math.round(c.weight * 100)}% dell'area — clic per copiare"
            onclick={() => oncopy(c.hex)}
          >
            {#if showHex}<span>{c.hex.toUpperCase()}</span>{/if}
          </button>
        {/each}
      </div>
      {#if showAvg && col.avg}
        <button
          class="sw avg"
          class:light={col.avg.L > 0.68}
          style:background={col.avg.hex}
          title="Colore medio area {i + 1}: {col.avg.hex.toUpperCase()} — clic per copiare"
          onclick={() => oncopy(col.avg.hex)}
        >
          <small>Media</small>
          {#if showHex}<span>{col.avg.hex.toUpperCase()}</span>{/if}
        </button>
      {/if}
    </div>
  {/each}
</div>

<style>
  .grid {
    display: flex;
    gap: 0;
    height: 100%;
    min-width: max-content;
  }
  .col {
    width: 104px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex-shrink: 0;
    min-height: 0;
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
    grid-template-rows: repeat(var(--rows), minmax(22px, 1fr));
    overflow: hidden;
    min-height: 0;
  }
  /* griglia unita: solo gli angoli esterni sono arrotondati */
  .col:first-child .swatches {
    border-radius: 8px 0 0 8px;
  }
  .col:last-child .swatches {
    border-radius: 0 8px 8px 0;
  }
  .col:first-child:last-child .swatches {
    border-radius: 8px;
  }
  .sw {
    all: unset;
    cursor: copy;
    display: flex;
    align-items: flex-end;
    padding: 0 8px 4px;
    font: 500 11px/1 var(--mono);
    color: rgb(255 255 255 / 0.85);
  }
  /* riga del colore medio: staccata dalla palette, ma unita tra le colonne */
  .sw.avg {
    height: 52px;
    flex-shrink: 0;
    flex-direction: column;
    align-items: flex-start;
    justify-content: flex-end;
    gap: 4px;
  }
  .avg small {
    font: 600 10px/1 var(--font);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    opacity: 0.8;
  }
  .col:first-child .avg {
    border-radius: 8px 0 0 8px;
  }
  .col:last-child .avg {
    border-radius: 0 8px 8px 0;
  }
  .col:first-child:last-child .avg {
    border-radius: 8px;
  }
  .sw.light {
    color: rgb(0 0 0 / 0.7);
  }
  .sw:hover {
    position: relative;
    z-index: 1;
    box-shadow: inset 0 0 0 2px rgb(255 255 255 / 0.85), inset 0 0 0 3px rgb(0 0 0 / 0.35);
  }
</style>
