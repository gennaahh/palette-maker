<script>
  // Griglia di composizione: una colonna per ogni colore selezionato nella palette.
  // La prima riga ("Base") contiene i colori originali; ogni riga aggiunta applica
  // le proprie regolazioni (luminosità, contrasto, saturazione…) a tutti i colori base.
  import { app } from './state.svelte.js';
  import { ADJUSTMENTS, defaultAdj } from './color.js';
  import Swatch from './Swatch.svelte';
  import { presets } from './presets.svelte.js';
  import Tabs from './Tabs.svelte';

  let { oncopy, onexport } = $props();

  const SHORT = { brightness: 'Lum', contrast: 'Contr', saturation: 'Sat', hue: 'Tono', temperature: 'Temp', tint: 'Tinta' };

  const n = $derived(app.picks.length);
  const lastRow = $derived(app.adjRows.length); // indice dell'ultima riga (0 = base)
  const selectedRow = $derived(app.adjRows.find((r) => r.id === app.selectedRowId) ?? null);

  function summary(adj) {
    const parts = ADJUSTMENTS.filter((a) => adj[a.key]).map(
      (a) => `${SHORT[a.key]} ${adj[a.key] > 0 ? '+' : '−'}${Math.abs(adj[a.key])}${a.unit ?? ''}`
    );
    return parts.length ? parts.join(' · ') : 'nessuna modifica';
  }

  // angoli esterni arrotondati della griglia unita
  function corner(r, c) {
    return [r === 0 && c === 0 && 'tl', r === 0 && c === n - 1 && 'tr', r === lastRow && c === 0 && 'bl', r === lastRow && c === n - 1 && 'br']
      .filter(Boolean)
      .join(' ');
  }

  function copyRow(colors) {
    oncopy(colors.map((c) => c.hex.toUpperCase()).join(' '), `Copiata la riga (${colors.length} colori)`);
  }

  // riordino colonne con drag & drop sulle intestazioni
  let dragFrom = $state(null);
  let dropAt = $state(null);
</script>

<section class="composer" onpointerenter={() => (app.hoverPane = 'composer')}>
  <Tabs kind="composition" label="Composizioni" addTitle="Nuova composizione" duplicate onadd={() => app.addComposition()} />
  <div class="body">
  <div class="main">
    <div class="toolbar">
      <span class="muted">{n} {n === 1 ? 'colore' : 'colori'} × {app.adjRows.length + 1} {app.adjRows.length ? 'righe' : 'riga'}</span>
      <div class="spacer"></div>
      {#if n}
        <button class="ghost small" onclick={() => (app.picks = [])}>Svuota selezione</button>
      {/if}
      <button class="small preset-btn" onclick={() => (presets.open = true)} title="Salva, applica, importa ed esporta preset di righe">
        Preset{#if presets.list.length}<span class="badge">{presets.list.length}</span>{/if}
      </button>
      <button class="small" disabled={!n} onclick={onexport} title="Esporta la composizione in CSS o JSON">Esporta</button>
    </div>

    <div class="scroll">
      {#if !n}
        <div class="placeholder">
          Clicca i colori della palette per selezionarli: compariranno qui come prima riga.<br />
          Poi aggiungi righe per crearne varianti cambiando luminosità, contrasto, saturazione e altro.
        </div>
      {:else}
        <div class="table" style:--n={n}>
          <!-- intestazioni colonne -->
          <div class="corner"></div>
          {#each app.picks as p, c (p.id)}
            <div
              class="colhead"
              class:drop={dropAt === c && dragFrom !== c}
              draggable="true"
              role="columnheader"
              tabindex="-1"
              title="Trascina per riordinare"
              ondragstart={(e) => { dragFrom = c; e.dataTransfer.effectAllowed = 'move'; }}
              ondragover={(e) => { e.preventDefault(); dropAt = c; }}
              ondragleave={() => dropAt === c && (dropAt = null)}
              ondrop={(e) => { e.preventDefault(); if (dragFrom != null && dragFrom !== c) app.movePick(dragFrom, c); dragFrom = dropAt = null; }}
              ondragend={() => (dragFrom = dropAt = null)}
            >
              <span class="dot" style:background={p.areaColor}></span>
              <span class="idx">{c + 1}</span>
              <button class="x" title="Togli dalla composizione" onclick={() => app.removePick(p.id)}>×</button>
            </div>
          {/each}

          <!-- riga base -->
          <div class="rowhead base">
            <div class="rname">Base</div>
            <div class="rsum">colori selezionati</div>
            <button class="rcopy" title="Copia tutti i colori della riga" onclick={() => copyRow(app.picks)}>Copia</button>
          </div>
          {#each app.picks as p, c (p.id)}
            <div class="cell {corner(0, c)}">
              <Swatch color={p} showHex={app.showHex} title="{p.hex.toUpperCase()} — clic per copiare" {oncopy} />
            </div>
          {/each}

          <!-- righe di regolazione -->
          {#each app.composed as { row, colors }, r (row.id)}
            <div
              class="rowhead"
              class:selected={row.id === app.selectedRowId}
              role="button"
              tabindex="0"
              onclick={() => (app.selectedRowId = row.id)}
              onkeydown={(e) => e.key === 'Enter' && (app.selectedRowId = row.id)}
            >
              <div class="rname">{row.name}</div>
              <div class="rsum">{summary(row.adj)}</div>
              <button class="rcopy" title="Copia tutti i colori della riga" onclick={(e) => (e.stopPropagation(), copyRow(colors))}>Copia</button>
            </div>
            {#each colors as color, c}
              <div class="cell {corner(r + 1, c)}">
                <Swatch {color} showHex={app.showHex} title="{color.hex.toUpperCase()} — clic per copiare" {oncopy} />
              </div>
            {/each}
          {/each}

          <div class="addrow">
            <button class="ghost small" onclick={() => app.addRow()}>+ Aggiungi riga</button>
          </div>
        </div>
      {/if}
    </div>
  </div>

  <aside class="editor">
    {#if selectedRow}
      <input class="name" bind:value={selectedRow.name} aria-label="Nome della riga" />
      <div class="sliders">
        {#each ADJUSTMENTS as a}
          <div class="adj">
            <div class="adj-top">
              <label for="adj-{a.key}">{a.label}</label>
              {#if a.hint}<span class="hint">{a.hint}</span>{/if}
              <span class="val" class:zero={!selectedRow.adj[a.key]}>{selectedRow.adj[a.key] > 0 ? '+' : ''}{selectedRow.adj[a.key]}{a.unit ?? ''}</span>
              <button
                class="reset"
                title="Azzera {a.label.toLowerCase()}"
                disabled={!selectedRow.adj[a.key]}
                onclick={() => (selectedRow.adj[a.key] = 0)}>↺</button
              >
            </div>
            <input
              id="adj-{a.key}"
              type="range"
              min={a.min}
              max={a.max}
              bind:value={selectedRow.adj[a.key]}
              ondblclick={() => (selectedRow.adj[a.key] = 0)}
            />
          </div>
        {/each}
      </div>
      <div class="editor-actions">
        <button class="small" onclick={() => app.addRow(selectedRow)}>Duplica</button>
        <button class="small ghost" onclick={() => (selectedRow.adj = defaultAdj())}>Azzera</button>
        <button class="small ghost danger" onclick={() => app.removeRow(selectedRow.id)}>Elimina</button>
      </div>
    {:else}
      <div class="editor-empty">
        {#if !n}
          Seleziona prima qualche colore dalla palette.
        {:else if !app.adjRows.length}
          Aggiungi una riga per creare una variante della palette base.
          <button class="small" onclick={() => app.addRow()}>+ Aggiungi riga</button>
        {:else}
          Clicca il nome di una riga per modificarne le regolazioni.
        {/if}
      </div>
    {/if}
  </aside>
  </div>
</section>

<style>
  .composer {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--panel);
  }
  .body {
    flex: 1;
    display: flex;
    min-width: 0;
    min-height: 0;
  }
  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    padding: 10px 16px 10px 20px;
    min-height: 50px;
  }
  .toolbar > * {
    white-space: nowrap;
  }
  .preset-btn {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .badge {
    min-width: 18px;
    padding: 0 5px;
    border-radius: 9px;
    background: var(--sunken);
    color: var(--muted);
    font-size: 11px;
    line-height: 18px;
    text-align: center;
  }
  .spacer {
    flex: 1;
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 4px 20px 20px;
  }
  .placeholder {
    min-height: 100%;
    display: grid;
    place-items: center;
    text-align: center;
    color: var(--muted);
    line-height: 1.6;
    border: 1px dashed var(--line-strong);
    border-radius: 12px;
    padding: 24px;
  }

  .table {
    display: grid;
    grid-template-columns: 150px repeat(var(--n), 96px);
    grid-auto-rows: 52px;
    grid-template-rows: 30px;
    width: max-content;
  }
  .corner {
    grid-column: 1;
  }
  .colhead {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 4px 6px 8px;
    cursor: grab;
    color: var(--muted);
    font-size: 12px;
    border-radius: 6px 6px 0 0;
  }
  .colhead.drop {
    box-shadow: inset 2px 0 0 var(--accent);
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .idx {
    flex: 1;
    font-variant-numeric: tabular-nums;
  }
  .x {
    all: unset;
    cursor: pointer;
    width: 18px;
    height: 18px;
    text-align: center;
    line-height: 18px;
    font-size: 15px;
    border-radius: 4px;
    opacity: 0;
  }
  .colhead:hover .x {
    opacity: 1;
  }
  .x:hover {
    background: var(--btn-hover);
    color: var(--text);
  }

  .rowhead {
    grid-column: 1;
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    padding: 0 10px 0 12px;
    margin-right: 8px;
    border-radius: 8px;
    cursor: pointer;
    outline: none;
    min-width: 0;
  }
  .rowhead.base {
    cursor: default;
  }
  .rowhead:not(.base):hover {
    background: var(--hover);
  }
  .rowhead.selected {
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    box-shadow: inset 3px 0 0 var(--accent);
  }
  .rname {
    font-weight: 600;
    font-size: 13px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    padding-right: 44px;
  }
  .rsum {
    font-size: 11px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .rcopy {
    all: unset;
    position: absolute;
    top: 7px;
    right: 6px;
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 4px;
    color: var(--muted);
    cursor: copy;
    opacity: 0;
  }
  .rowhead:hover .rcopy,
  .rcopy:focus-visible {
    opacity: 1;
  }
  .rcopy:hover {
    background: var(--btn-hover);
    color: var(--text);
  }
  .cell {
    display: flex;
    overflow: hidden;
  }
  .tl { border-top-left-radius: 8px; }
  .tr { border-top-right-radius: 8px; }
  .bl { border-bottom-left-radius: 8px; }
  .br { border-bottom-right-radius: 8px; }
  .addrow {
    grid-column: 1 / -1;
    padding-top: 10px;
  }

  .editor {
    width: 270px;
    flex-shrink: 0;
    border-left: 1px solid var(--line);
    padding: 14px 16px;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .name {
    font: inherit;
    font-weight: 600;
    color: var(--text);
    background: var(--hover);
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    padding: 7px 10px;
    outline: none;
  }
  .name:focus {
    border-color: var(--accent);
  }
  .sliders {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .adj-top {
    display: flex;
    align-items: baseline;
    gap: 6px;
    margin-bottom: 2px;
  }
  .adj-top label {
    font-size: 13px;
  }
  .hint {
    font-size: 11px;
    color: var(--muted);
  }
  .val {
    margin-left: auto;
    font: 600 12px var(--mono);
  }
  .val.zero {
    color: var(--muted);
    font-weight: 400;
  }
  .reset {
    all: unset;
    cursor: pointer;
    width: 18px;
    text-align: center;
    border-radius: 4px;
    color: var(--muted);
  }
  .reset:disabled {
    visibility: hidden;
  }
  .reset:hover {
    background: var(--btn-hover);
    color: var(--text);
  }
  .adj input {
    width: 100%;
    margin: 0;
  }
  .editor-actions {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .editor-empty {
    color: var(--muted);
    line-height: 1.6;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }
  .muted {
    color: var(--muted);
    font-size: 13px;
  }
</style>
