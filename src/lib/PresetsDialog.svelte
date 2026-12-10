<script>
  // Composition presets dialog: save the current rows, apply, rename,
  // delete, export/import (several presets at once too, by selecting or dragging files).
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

  const SHORT = { brightness: 'Bri', contrast: 'Con', saturation: 'Sat', hue: 'Hue', temperature: 'Temp', tint: 'Tint' };
  const summary = (adj) =>
    ADJUSTMENTS.filter((a) => adj[a.key])
      .map((a) => `${SHORT[a.key]} ${adj[a.key] > 0 ? '+' : '−'}${Math.abs(adj[a.key])}${a.unit ?? ''}`)
      .join(' · ') || 'no changes';

  // preview: the preset rows applied to the selected colors (max 8)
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
    const msg = ids.length === 1 ? `Delete the preset “${presets.list.find((p) => p.id === ids[0])?.name}”?` : `Delete ${ids.length} presets?`;
    if (!confirm(msg)) return;
    presets.remove(ids);
    selected = selected.filter((id) => !ids.includes(id));
  }

  function apply(id, mode) {
    if (mode === 'replace' && app.adjRows.length) {
      if (!confirm(`Replace the ${app.adjRows.length} current rows of the composition?`)) return;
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
      <h2>Composition presets</h2>
      <button class="icon ghost" aria-label="Close" onclick={() => (presets.open = false)}>×</button>
    </header>
    <p class="lead">A preset holds the adjustment rows (names and values), not the colors: it can be applied to any selection, in any project.</p>

    <form class="save" onsubmit={(e) => { e.preventDefault(); save(); }}>
      <input
        bind:value={newName}
        placeholder={app.adjRows.length ? `Preset ${presets.list.length + 1}` : 'Add some rows to the composition first'}
        disabled={!app.adjRows.length}
        aria-label="New preset name"
      />
      <button class="small primary" type="submit" disabled={!app.adjRows.length}>
        Save the {app.adjRows.length || ''} current rows
      </button>
    </form>

    <div class="bulk">
      <label class="check">
        <input type="checkbox" checked={allSelected} indeterminate={selected.length > 0 && !allSelected} disabled={!presets.list.length} onchange={() => (selected = allSelected ? [] : presets.list.map((p) => p.id))} />
        {selected.length ? `${selected.length} selected` : 'Select'}
      </label>
      <div class="spacer"></div>
      <button class="small ghost" disabled={!selected.length} onclick={() => presets.exportPresets(selected)}>Export</button>
      <button class="small ghost danger" disabled={!selected.length} onclick={() => remove(selected)}>Delete</button>
      <button class="small" onclick={() => fileInput.click()}>Import…</button>
    </div>

    <ul class="list">
      {#each presets.list as p (p.id)}
        <li class:checked={selected.includes(p.id)}>
          <input type="checkbox" checked={selected.includes(p.id)} onchange={() => (selected = selected.includes(p.id) ? selected.filter((x) => x !== p.id) : [...selected, p.id])} aria-label="Select {p.name}" />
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
              <span class="muted">{p.rows.length} {p.rows.length === 1 ? 'row' : 'rows'}</span>
              <div class="spacer"></div>
              <button class="icon ghost" title="Rename" aria-label="Rename {p.name}" onclick={() => { editingId = p.id; editName = p.name; }}>✎</button>
              <button class="icon ghost" title="Export" aria-label="Export {p.name}" onclick={() => presets.exportPresets([p.id])}>⤓</button>
              <button class="icon ghost danger" title="Delete" aria-label="Delete {p.name}" onclick={() => remove([p.id])}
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
              <button class="small" onclick={() => apply(p.id, 'replace')} title="Replaces the composition's rows">Apply</button>
              <button class="small ghost" onclick={() => apply(p.id, 'append')} title="Appends the rows after the existing ones">Add to rows</button>
            </div>
          </div>
        </li>
      {:else}
        <li class="empty">No saved presets. Create some rows in the composition and save them here, or import a presets file.</li>
      {/each}
    </ul>

    <div class="drophint">Drop preset <b>.json</b> files here to import them</div>
    {#if dragOver}<div class="dropzone">Drop to import</div>{/if}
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
