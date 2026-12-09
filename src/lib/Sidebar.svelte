<script>
  // Barra laterale con la lista dei progetti: apertura, rinomina, eliminazione,
  // esportazione/importazione multipla (selezione o trascinamento file).
  import { app } from './state.svelte.js';
  import { projects } from './projects.svelte.js';

  let fileInput;
  let dragOver = $state(false);
  let editingId = $state(null);
  let editName = $state('');

  const sel = $derived(projects.selected);
  const allSelected = $derived(projects.list.length > 0 && sel.length === projects.list.length);
  // con quote enormi (GB) la barra resta comunque visibile
  const usagePct = $derived(projects.quota ? Math.min(100, Math.max(1, (projects.usage / projects.quota) * 100)) : 0);

  const rtf = new Intl.RelativeTimeFormat('it', { numeric: 'auto' });
  const dtf = new Intl.DateTimeFormat('it', { day: 'numeric', month: 'short', year: 'numeric' });
  function when(ts) {
    const s = (ts - Date.now()) / 1000;
    if (s > -45) return 'adesso';
    if (s > -3600) return rtf.format(Math.round(s / 60), 'minute');
    if (s > -86400) return rtf.format(Math.round(s / 3600), 'hour');
    if (s > -7 * 86400) return rtf.format(Math.round(s / 86400), 'day');
    return dtf.format(ts);
  }
  // aggiorna le date relative ogni minuto
  let now = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 60000);
    return () => clearInterval(t);
  });

  function size(b) {
    const units = [['GB', 1024 ** 3], ['MB', 1024 ** 2], ['KB', 1024]];
    for (const [u, f] of units) if (b >= f) return `${(b / f).toLocaleString('it', { maximumFractionDigits: 1 })} ${u}`;
    return `${b} byte`;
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
    const names = projects.list.filter((m) => ids.includes(m.id)).map((m) => `«${m.name}»`);
    const msg =
      ids.length === 1 ? `Eliminare il progetto ${names[0]}?` : `Eliminare ${ids.length} progetti?`;
    if (confirm(`${msg}\nL'operazione non si può annullare: esportali prima se vuoi conservarli.`)) projects.remove(ids);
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
    <span class="title">Progetti</span>
    <span class="muted">{projects.list.length}</span>
    <div class="spacer"></div>
    <button class="small primary" onclick={() => { projects.newProject(); projects.open = false; }}>+ Nuovo</button>
    <button class="icon ghost" title="Chiudi" aria-label="Chiudi la barra dei progetti" onclick={() => (projects.open = false)}>×</button>
  </div>

  <div class="bulk">
    <label class="check" title="Seleziona tutti">
      <input type="checkbox" checked={allSelected} indeterminate={sel.length > 0 && !allSelected} disabled={!projects.list.length} onchange={toggleAll} />
      {sel.length ? `${sel.length} selezionati` : 'Seleziona'}
    </label>
    <div class="spacer"></div>
    <button class="small ghost" disabled={!sel.length} onclick={() => projects.exportProjects(sel)} title="Esporta i progetti selezionati in un file .json">Esporta</button>
    <button class="small ghost danger" disabled={!sel.length} onclick={() => remove(sel)}>Elimina</button>
    <button class="small" onclick={() => fileInput.click()} title="Importa file .json esportati o immagini">Importa…</button>
  </div>

  <ul class="list">
    {#each projects.list as m (m.id)}
      {@const current = m.id === app.projectId}
      {@const name = current ? app.projectName : m.name}
      <li class:current class:checked={sel.includes(m.id)}>
        <input type="checkbox" checked={sel.includes(m.id)} onchange={() => toggle(m.id)} aria-label="Seleziona {name}" />
        <button class="item" onclick={() => open(m.id)} title={current ? 'Progetto aperto' : 'Apri il progetto'}>
          <span class="thumb">
            {#if m.thumb}
              <img src={m.thumb} alt="" />
            {:else}
              <span class="noimg">nessuna immagine</span>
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
              {#if current}<b>aperto</b>{' · '}{/if}{[(now, when(m.updatedAt)), m.counts?.images > 1 && `${m.counts.images} immagini`, m.counts && `${m.counts.picks} ${m.counts.picks === 1 ? 'colore' : 'colori'}`].filter(Boolean).join(' · ')}
            </span>
            {#if m.hexes?.length}
              <span class="strip">
                {#each m.hexes as hex}<i style:background={hex}></i>{/each}
              </span>
            {/if}
          </span>
        </button>
        <div class="actions">
          <button class="icon ghost" title="Rinomina" aria-label="Rinomina {name}" onclick={() => startRename(m)}>✎</button>
          <button class="icon ghost" title="Esporta" aria-label="Esporta {name}" onclick={() => projects.exportProjects([m.id])}>⤓</button>
          <button class="icon ghost danger" title="Elimina" aria-label="Elimina {name}" onclick={() => remove([m.id])}
            ><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"
              ><path d="M2.5 4h11M6.5 4V2.5h3V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v4.5M9.2 6.5v4.5" /></svg
            ></button>
        </div>
      </li>
    {:else}
      <li class="empty">
        Nessun progetto salvato.<br />I progetti si salvano da soli appena carichi un'immagine o selezioni dei colori.
      </li>
    {/each}
  </ul>

  <div class="foot">
    <div class="drophint">Trascina qui file <b>.json</b> esportati o immagini per importarli</div>
    {#if !projects.available}
      <div class="warn">Il browser non consente di salvare dati: i progetti non verranno conservati. Usa l'esportazione per tenerli.</div>
    {:else}
      <div class="usage" class:full={projects.storageFull || usagePct > 90} title="Spazio occupato da Palette Maker nel browser (stima del browser)">
        {#if projects.quota}<div class="bar"><i style:width="{usagePct}%"></i></div>{/if}
        <span>{size(projects.usage)} usati{#if projects.quota}{' '}su {size(projects.quota)} disponibili{/if}</span>
      </div>
    {/if}
    {#if projects.storageFull}
      <div class="warn">Spazio esaurito: le ultime modifiche non sono salvate. Esporta ed elimina qualche progetto.</div>
    {/if}
  </div>

  {#if dragOver}
    <div class="dropzone">Rilascia per importare</div>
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
