<script>
  // Sidebar with the project list: open, rename, delete,
  // bulk export/import (selection or file drag).
  import { app } from './state.svelte.js';
  import { projects } from './projects.svelte.js';

  let fileInput;
  let dragOver = $state(false);
  let editingId = $state(null);
  let editName = $state('');

  const sel = $derived(projects.selected);
  const allSelected = $derived(projects.list.length > 0 && sel.length === projects.list.length);
  // with huge quotas (GB) the bar stays visible anyway
  const usagePct = $derived(projects.quota ? Math.min(100, Math.max(1, (projects.usage / projects.quota) * 100)) : 0);

  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const dtf = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' });
  function when(ts) {
    const s = (ts - Date.now()) / 1000;
    if (s > -45) return 'just now';
    if (s > -3600) return rtf.format(Math.round(s / 60), 'minute');
    if (s > -86400) return rtf.format(Math.round(s / 3600), 'hour');
    if (s > -7 * 86400) return rtf.format(Math.round(s / 86400), 'day');
    return dtf.format(ts);
  }
  // refresh relative dates every minute
  let now = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 60000);
    return () => clearInterval(t);
  });

  function size(b) {
    const units = [['GB', 1024 ** 3], ['MB', 1024 ** 2], ['KB', 1024]];
    for (const [u, f] of units) if (b >= f) return `${(b / f).toLocaleString('en', { maximumFractionDigits: 1 })} ${u}`;
    return `${b} bytes`;
  }

  function toggle(id) {
    projects.selected = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
  }

  function toggleAll() {
    projects.selected = allSelected ? [] : projects.list.map((m) => m.id);
  }

  async function open(id) {
    if (editingId) return;
    if (id !== app.projectId) await projects.openProject(id);
    projects.open = false;
  }

  function startRename(m) {
    editingId = m.id;
    editName = m.id === app.projectId ? app.projectName : m.name;
  }

  function commitRename() {
    if (editingId) projects.rename(editingId, editName);
    editingId = null;
  }

  function remove(ids) {
    const names = projects.list.filter((m) => ids.includes(m.id)).map((m) => `“${m.name}”`);
    const msg =
      ids.length === 1 ? `Delete the project ${names[0]}?` : `Delete ${ids.length} projects?`;
    if (confirm(`${msg}\nThis cannot be undone: export them first if you want to keep them.`)) projects.remove(ids);
  }

  async function importList(files) {
    files = [...files];
    if (files.length) await projects.importFiles(files);
  }

  function onDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    dragOver = false;
    importList(e.dataTransfer?.files ?? []);
  }

  function autofocus(node) {
    node.focus();
    node.select();
  }
</script>

<input bind:this={fileInput} type="file" accept=".json,application/json,image/*" multiple hidden onchange={(e) => { importList(e.currentTarget.files); e.currentTarget.value = ''; }} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<div class="backdrop" onclick={() => (projects.open = false)}></div>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<aside
  class="sidebar"
  class:over={dragOver}
  ondragover={(e) => { e.preventDefault(); e.stopPropagation(); dragOver = true; }}
  ondragleave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) dragOver = false; }}
  ondrop={onDrop}
>
  <div class="top">
    <span class="title">Projects</span>
    <span class="muted">{projects.list.length}</span>
    <div class="spacer"></div>
    <button class="small primary" onclick={() => { projects.newProject(); projects.open = false; }}>+ New</button>
    <button class="icon ghost" title="Close" aria-label="Close the projects sidebar" onclick={() => (projects.open = false)}>×</button>
  </div>

  <div class="bulk">
    <label class="check" title="Select all">
      <input type="checkbox" checked={allSelected} indeterminate={sel.length > 0 && !allSelected} disabled={!projects.list.length} onchange={toggleAll} />
      {sel.length ? `${sel.length} selected` : 'Select'}
    </label>
    <div class="spacer"></div>
    <button class="small ghost" disabled={!sel.length} onclick={() => projects.exportProjects(sel)} title="Export the selected projects to a .json file">Export</button>
    <button class="small ghost danger" disabled={!sel.length} onclick={() => remove(sel)}>Delete</button>
    <button class="small" onclick={() => fileInput.click()} title="Import exported .json files or images">Import…</button>
  </div>

  <ul class="list">
    {#each projects.list as m (m.id)}
      {@const current = m.id === app.projectId}
      {@const name = current ? app.projectName : m.name}
      <li class:current class:checked={sel.includes(m.id)}>
        <input type="checkbox" checked={sel.includes(m.id)} onchange={() => toggle(m.id)} aria-label="Select {name}" />
        <button class="item" onclick={() => open(m.id)} title={current ? 'Open project' : 'Open the project'}>
          <span class="thumb">
            {#if m.thumb}
              <img src={m.thumb} alt="" />
            {:else}
              <span class="noimg">no image</span>
            {/if}
          </span>
          <span class="info">
            {#if editingId === m.id}
              <!-- svelte-ignore a11y_autofocus -->
              <input
                class="rename"
                bind:value={editName}
                use:autofocus
                onclick={(e) => e.stopPropagation()}
                onblur={commitRename}
                onkeydown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') editingId = null;
                  e.stopPropagation();
                }}
              />
            {:else}
              <span class="name">{name}</span>
            {/if}
            <span class="meta">
              {#if current}<b>open</b>{' · '}{/if}{[(now, when(m.updatedAt)), m.counts?.images > 1 && `${m.counts.images} images`, m.counts && `${m.counts.picks} ${m.counts.picks === 1 ? 'color' : 'colors'}`].filter(Boolean).join(' · ')}
            </span>
            {#if m.hexes?.length}
              <span class="strip">
                {#each m.hexes as hex}<i style:background={hex}></i>{/each}
              </span>
            {/if}
          </span>
        </button>
        <div class="actions">
          <button class="icon ghost" title="Rename" aria-label="Rename {name}" onclick={() => startRename(m)}>✎</button>
          <button class="icon ghost" title="Export" aria-label="Export {name}" onclick={() => projects.exportProjects([m.id])}>⤓</button>
          <button class="icon ghost danger" title="Delete" aria-label="Delete {name}" onclick={() => remove([m.id])}
            ><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"
              ><path d="M2.5 4h11M6.5 4V2.5h3V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v4.5M9.2 6.5v4.5" /></svg
            ></button>
        </div>
      </li>
    {:else}
      <li class="empty">
        No saved projects.<br />Projects save themselves as soon as you load an image or select some colors.
      </li>
    {/each}
  </ul>

  <div class="foot">
    <div class="drophint">Drop exported <b>.json</b> files or images here to import them</div>
    {#if !projects.available}
      <div class="warn">The browser does not allow saving data: projects will not be kept. Use export to keep them.</div>
    {:else}
      <div class="usage" class:full={projects.storageFull || usagePct > 90} title="Space used by Palette Maker in the browser (browser estimate)">
        {#if projects.quota}<div class="bar"><i style:width="{usagePct}%"></i></div>{/if}
        <span>{size(projects.usage)} used{#if projects.quota}{' '}of {size(projects.quota)} available{/if}</span>
      </div>
    {/if}
    {#if projects.storageFull}
      <div class="warn">Storage full: the latest changes are not saved. Export and delete some projects.</div>
    {/if}
  </div>

  {#if dragOver}
    <div class="dropzone">Drop to import</div>
  {/if}
</aside>

<style>
  .backdrop {
    position: fixed;
    inset: 56px 0 0 0;
    background: rgb(0 0 0 / 0.25);
    z-index: 20;
  }
  .sidebar {
    position: fixed;
    top: 56px;
    left: 0;
    bottom: 0;
    width: 360px;
    z-index: 21;
    display: flex;
    flex-direction: column;
    background: var(--panel);
    border-right: 1px solid var(--line);
    box-shadow: 8px 0 30px var(--shadow);
    animation: slide 0.15s ease-out;
  }
  @keyframes slide {
    from {
      transform: translateX(-24px);
      opacity: 0;
    }
  }
  .top,
  .bulk {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 14px 0 16px;
  }
  .bulk {
    padding: 10px 14px 10px 16px;
    border-bottom: 1px solid var(--line);
  }
  .title {
    font-weight: 600;
  }
  .muted {
    color: var(--muted);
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
    white-space: nowrap;
  }
  .icon {
    width: 28px;
    height: 28px;
    padding: 0;
    display: grid;
    place-items: center;
    border: 0;
    font-size: 14px;
    color: var(--muted);
  }
  .icon:hover {
    color: var(--text);
  }

  .list {
    flex: 1;
    overflow: auto;
    margin: 0;
    padding: 6px 8px;
    list-style: none;
  }
  li {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 6px 6px 8px;
    border-radius: 10px;
  }
  li:hover {
    background: var(--hover);
  }
  li.current {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    box-shadow: inset 3px 0 0 var(--accent);
  }
  .item {
    all: unset;
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 10px;
    cursor: pointer;
  }
  .thumb {
    width: 72px;
    height: 52px;
    flex-shrink: 0;
    border-radius: 6px;
    overflow: hidden;
    background: var(--sunken);
    display: grid;
    place-items: center;
  }
  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .noimg {
    font-size: 10px;
    color: var(--muted);
    text-align: center;
    line-height: 1.2;
    padding: 4px;
  }
  .info {
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
  }
  .name {
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .rename {
    font: inherit;
    font-weight: 600;
    color: var(--text);
    background: var(--bg);
    border: 1px solid var(--accent);
    border-radius: 5px;
    padding: 1px 5px;
    outline: none;
    width: 100%;
  }
  .meta {
    font-size: 11px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meta b {
    color: var(--accent);
    font-weight: 600;
  }
  .strip {
    display: flex;
    height: 8px;
    border-radius: 3px;
    overflow: hidden;
    width: 150px;
  }
  .strip i {
    flex: 1;
  }
  .actions {
    display: flex;
    flex-direction: column;
    opacity: 0;
  }
  li:hover .actions,
  .actions:focus-within {
    opacity: 1;
  }
  .actions .icon {
    width: 24px;
    height: 20px;
    font-size: 12px;
  }
  .empty {
    display: block;
    padding: 24px 12px;
    color: var(--muted);
    text-align: center;
    line-height: 1.6;
  }
  .empty:hover {
    background: none;
  }

  .foot {
    border-top: 1px solid var(--line);
    padding: 12px 16px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    font-size: 12px;
    color: var(--muted);
  }
  .drophint {
    text-align: center;
    padding: 10px;
    border: 1px dashed var(--line-strong);
    border-radius: 8px;
  }
  .usage {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .bar {
    height: 4px;
    border-radius: 2px;
    background: var(--sunken);
    overflow: hidden;
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .usage.full .bar i {
    background: var(--danger);
  }
  .warn {
    color: var(--danger);
    line-height: 1.5;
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
