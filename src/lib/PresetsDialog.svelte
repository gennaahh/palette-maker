<script>
  // Finestra dei preset di composizione: salva le righe attuali, applica, rinomina,
  // elimina, esporta/importa (anche più preset insieme, selezionando o trascinando file).
  import { app } from './state.svelte.js';
  import { presets } from './presets.svelte.js';
  import { adjustColor, ADJUSTMENTS } from './color.js';

  let dialog;
  let fileInput;
  let newName = $state('');
  let selected = $state([]);
  let editingId = $state(null);
  let editName = $state('');
  let dragOver = $state(false);

  const SHORT = { brightness: 'Lum', contrast: 'Contr', saturation: 'Sat', hue: 'Tono', temperature: 'Temp', tint: 'Tinta' };
  const summary = (adj) =>
    ADJUSTMENTS.filter((a) => adj[a.key])
      .map((a) => `${SHORT[a.key]} ${adj[a.key] > 0 ? '+' : '−'}${Math.abs(adj[a.key])}${a.unit ?? ''}`)
      .join(' · ') || 'nessuna modifica';

  // anteprima: le righe del preset applicate ai colori selezionati (max 8)
  const previewPicks = $derived(app.picks.slice(0, 8));
  const preview = (row) => previewPicks.map((p) => adjustColor(p, row.adj, app.pivotL).hex);

  const allSelected = $derived(presets.list.length > 0 && selected.length === presets.list.length);

  $effect(() => {
    if (presets.open && !dialog.open) {
      newName = '';
      selected = [];
      dialog.showModal();
    } else if (!presets.open && dialog.open) dialog.close();
  });

  function save() {
    if (presets.saveCurrent(newName)) newName = '';
  }

  function remove(ids) {
    const msg = ids.length === 1 ? `Eliminare il preset «${presets.list.find((p) => p.id === ids[0])?.name}»?` : `Eliminare ${ids.length} preset?`;
    if (!confirm(msg)) return;
    presets.remove(ids);
    selected = selected.filter((id) => !ids.includes(id));
  }

  function apply(id, mode) {
    if (mode === 'replace' && app.adjRows.length) {
      if (!confirm(`Sostituire le ${app.adjRows.length} righe attuali della composizione?`)) return;
    }
    presets.apply(id, mode);
    presets.open = false;
  }

  function commitRename() {
    if (editingId) presets.rename(editingId, editName);
    editingId = null;
  }

  async function importList(files) {
    files = [...files].filter((f) => /\.json$/i.test(f.name) || f.type === 'application/json');
    if (files.length) await presets.importFiles(files);
  }

  function autofocus(node) {
    node.focus();
    node.select();
  }
</script>

<input bind:this={fileInput} type="file" accept=".json,application/json" multiple hidden onchange={(e) => { importList(e.currentTarget.files); e.currentTarget.value = ''; }} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<dialog
  bind:this={dialog}
  class:over={dragOver}
  onclose={() => (presets.open = false)}
  onclick={(e) => e.target === dialog && (presets.open = false)}
  ondragover={(e) => { e.preventDefault(); e.stopPropagation(); dragOver = true; }}
  ondragleave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) dragOver = false; }}
  ondrop={(e) => { e.preventDefault(); e.stopPropagation(); dragOver = false; importList(e.dataTransfer?.files ?? []); }}
>
  <div class="inner">
    <header>
      <h2>Preset di composizione</h2>
      <button class="icon ghost" aria-label="Chiudi" onclick={() => (presets.open = false)}>×</button>
    </header>
    <p class="lead">Un preset contiene le righe di regolazione (nomi e valori), non i colori: si applica a qualsiasi selezione, in qualsiasi progetto.</p>

    <form class="save" onsubmit={(e) => { e.preventDefault(); save(); }}>
      <input
        bind:value={newName}
        placeholder={app.adjRows.length ? `Preset ${presets.list.length + 1}` : 'Aggiungi prima delle righe alla composizione'}
        disabled={!app.adjRows.length}
        aria-label="Nome del nuovo preset"
      />
      <button class="small primary" type="submit" disabled={!app.adjRows.length}>
        Salva le {app.adjRows.length || ''} righe attuali
      </button>
    </form>

    <div class="bulk">
      <label class="check">
        <input type="checkbox" checked={allSelected} indeterminate={selected.length > 0 && !allSelected} disabled={!presets.list.length} onchange={() => (selected = allSelected ? [] : presets.list.map((p) => p.id))} />
        {selected.length ? `${selected.length} selezionati` : 'Seleziona'}
      </label>
      <div class="spacer"></div>
      <button class="small ghost" disabled={!selected.length} onclick={() => presets.exportPresets(selected)}>Esporta</button>
      <button class="small ghost danger" disabled={!selected.length} onclick={() => remove(selected)}>Elimina</button>
      <button class="small" onclick={() => fileInput.click()}>Importa…</button>
    </div>

    <ul class="list">
      {#each presets.list as p (p.id)}
        <li class:checked={selected.includes(p.id)}>
          <input type="checkbox" checked={selected.includes(p.id)} onchange={() => (selected = selected.includes(p.id) ? selected.filter((x) => x !== p.id) : [...selected, p.id])} aria-label="Seleziona {p.name}" />
          <div class="body">
            <div class="top">
              {#if editingId === p.id}
                <input
                  class="rename"
                  bind:value={editName}
                  use:autofocus
                  onblur={commitRename}
                  onkeydown={(e) => {
                    if (e.key === 'Enter') commitRename();
                    if (e.key === 'Escape') { e.preventDefault(); editingId = null; }
                    e.stopPropagation();
                  }}
                />
              {:else}
                <span class="name">{p.name}</span>
              {/if}
              <span class="muted">{p.rows.length} {p.rows.length === 1 ? 'riga' : 'righe'}</span>
              <div class="spacer"></div>
              <button class="icon ghost" title="Rinomina" aria-label="Rinomina {p.name}" onclick={() => { editingId = p.id; editName = p.name; }}>✎</button>
              <button class="icon ghost" title="Esporta" aria-label="Esporta {p.name}" onclick={() => presets.exportPresets([p.id])}>⤓</button>
              <button class="icon ghost danger" title="Elimina" aria-label="Elimina {p.name}" onclick={() => remove([p.id])}
                ><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"
                  ><path d="M2.5 4h11M6.5 4V2.5h3V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v4.5M9.2 6.5v4.5" /></svg
                ></button
              >
            </div>
            <div class="rows">
              {#each p.rows as row}
                <div class="row">
                  {#if previewPicks.length}
                    <span class="strip">{#each preview(row) as hex}<i style:background={hex}></i>{/each}</span>
                  {/if}
                  <span class="rname">{row.name}</span>
                  <span class="rsum">{summary(row.adj)}</span>
                </div>
              {/each}
            </div>
            <div class="apply">
              <button class="small" onclick={() => apply(p.id, 'replace')} title="Sostituisce le righe della composizione">Applica</button>
              <button class="small ghost" onclick={() => apply(p.id, 'append')} title="Aggiunge le righe in fondo a quelle esistenti">Aggiungi alle righe</button>
            </div>
          </div>
        </li>
      {:else}
        <li class="empty">Nessun preset salvato. Crea delle righe nella composizione e salvale qui, oppure importa un file di preset.</li>
      {/each}
    </ul>

    <div class="drophint">Trascina qui file <b>.json</b> di preset per importarli</div>
    {#if dragOver}<div class="dropzone">Rilascia per importare</div>{/if}
  </div>
</dialog>

<style>
  dialog {
    width: min(640px, calc(100vw - 48px));
    max-height: calc(100vh - 80px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--panel);
    color: var(--text);
    box-shadow: 0 20px 60px var(--shadow);
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.35);
  }
  .inner {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 18px 20px 16px;
    max-height: calc(100vh - 82px);
  }
  header {
    display: flex;
    align-items: center;
  }
  h2 {
    margin: 0;
    font-size: 17px;
    flex: 1;
  }
  .lead {
    margin: -4px 0 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
  }
  .save {
    display: flex;
    gap: 8px;
  }
  .save input,
  .rename {
    font: inherit;
    color: var(--text);
    background: var(--bg);
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    padding: 6px 10px;
    outline: none;
    min-width: 0;
  }
  .save input {
    flex: 1;
  }
  .save input:focus,
  .rename:focus {
    border-color: var(--accent);
  }
  .bulk {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-top: 4px;
    border-top: 1px solid var(--line);
    padding-top: 12px;
  }
  .spacer {
    flex: 1;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--muted);
    font-size: 13px;
    cursor: pointer;
  }
  .muted {
    color: var(--muted);
    font-size: 12px;
  }
  .icon {
    width: 26px;
    height: 26px;
    padding: 0;
    display: grid;
    place-items: center;
    border: 0;
    font-size: 13px;
    color: var(--muted);
  }
  .icon:hover {
    color: var(--text);
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 60px;
  }
  li {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  li.checked {
    border-color: color-mix(in srgb, var(--accent) 50%, var(--line));
  }
  li > input {
    margin-top: 6px;
  }
  .body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .name {
    font-weight: 600;
  }
  .rows {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 12px;
    min-width: 0;
  }
  .strip {
    display: flex;
    width: 120px;
    height: 14px;
    border-radius: 3px;
    overflow: hidden;
    flex-shrink: 0;
  }
  .strip i {
    flex: 1;
  }
  .rname {
    font-weight: 500;
    white-space: nowrap;
  }
  .rsum {
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .apply {
    display: flex;
    gap: 6px;
  }
  .empty {
    display: block;
    color: var(--muted);
    text-align: center;
    border-style: dashed;
    padding: 20px;
    line-height: 1.6;
  }
  .drophint {
    text-align: center;
    font-size: 12px;
    color: var(--muted);
  }
  .dropzone {
    position: absolute;
    inset: 8px;
    border: 2px dashed var(--accent);
    border-radius: 12px;
    background: color-mix(in srgb, var(--panel) 85%, var(--accent));
    display: grid;
    place-items: center;
    font-weight: 600;
    color: var(--accent);
    pointer-events: none;
  }
</style>
