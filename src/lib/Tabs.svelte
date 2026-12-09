<script>
  // Barra di schede di una sezione (immagini, palette o composizioni).
  // Clic: apri · doppio clic: rinomina · clic centrale o ×: chiudi · trascina: riordina.
  // La rotellina scorre la barra in orizzontale.
  import { app } from './state.svelte.js';
  import { tick } from 'svelte';

  /** kind: 'image' | 'palette' | 'composition' */
  let { kind, label, addTitle, thumbs = false, duplicate = false, onadd, tools } = $props();

  const items = $derived(app.tabsOf(kind));
  const active = $derived(app.activeOf(kind));

  let editing = $state(null);
  let draft = $state('');
  let dragId = $state(null);
  let overId = $state(null);
  let bar = $state();

  function startEdit(t) {
    editing = t.id;
    draft = t.name;
    tick().then(() => bar?.querySelector('input.rename')?.select());
  }

  function commit() {
    if (editing != null) app.renameTab(kind, editing, draft);
    editing = null;
  }

  function close(t) {
    if (app.tabHasContent(kind, t.id) && !confirm(`Chiudere "${t.name}"? Il suo contenuto verrà eliminato dal progetto.`)) return;
    app.closeTab(kind, t.id);
  }

  // la scheda attiva resta visibile anche quando la barra scorre
  $effect(() => {
    active;
    items.length;
    tick().then(() => bar?.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  });

  function onWheel(e) {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      bar.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  }

  // le palette sono raggruppate per immagine: un separatore tra un gruppo e l'altro
  const groupStart = (i) => kind === 'palette' && i > 0 && items[i].imageId !== items[i - 1].imageId;
  const thumbOf = (t) => (thumbs ? app.imgs[t.imageId ?? t.id]?.thumb : null);
  // le palette libere (senza immagine) mostrano i loro primi colori al posto della miniatura
  const strip = (t) => (kind === 'palette' && t.imageId == null ? (t.bases ?? []).slice(0, 4) : null);
</script>

<div class="tabbar">
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="tabs" role="tablist" aria-label={label} bind:this={bar} onwheel={onWheel}>
    {#each items as t, i (t.id)}
      {#if groupStart(i)}<span class="sep" aria-hidden="true"></span>{/if}
      <div
        class="tab"
        class:active={t.id === active}
        class:over={overId === t.id && dragId !== t.id}
        role="tab"
        tabindex="0"
        aria-selected={t.id === active}
        title={`${t.name}${i < 9 ? ` · Alt+${i + 1}` : ''} — doppio clic per rinominare`}
        draggable={editing !== t.id}
        onclick={() => app.selectTab(kind, t.id)}
        ondblclick={() => startEdit(t)}
        onauxclick={(e) => e.button === 1 && (e.preventDefault(), close(t))}
        onmousedown={(e) => e.button === 1 && e.preventDefault()}
        onkeydown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); app.selectTab(kind, t.id); }
          else if (e.key === 'F2') startEdit(t);
        }}
        ondragstart={(e) => { dragId = t.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-tab', String(t.id)); }}
        ondragover={(e) => { if (dragId != null) { e.preventDefault(); overId = t.id; } }}
        ondragleave={() => overId === t.id && (overId = null)}
        ondrop={(e) => { e.preventDefault(); if (dragId != null) app.moveTab(kind, dragId, t.id); dragId = overId = null; }}
        ondragend={() => (dragId = overId = null)}
      >
        {#if strip(t)}
          <span class="strip" aria-hidden="true">
            {#each strip(t) as b (b.id)}<i style:background={b.hex}></i>{:else}<i class="none"></i>{/each}
          </span>
        {:else if thumbOf(t)}
          <img class="thumb" src={thumbOf(t)} alt="" />
        {/if}
        {#if editing === t.id}
          <input
            class="rename"
            bind:value={draft}
            onblur={commit}
            onclick={(e) => e.stopPropagation()}
            ondblclick={(e) => e.stopPropagation()}
            onkeydown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commit();
              else if (e.key === 'Escape') editing = null;
            }}
            size={Math.max(6, draft.length + 1)}
            aria-label="Nome della scheda"
          />
        {:else}
          <span class="name">{t.name}</span>
        {/if}
        <button
          class="x"
          title="Chiudi (clic centrale)"
          aria-label={`Chiudi ${t.name}`}
          onclick={(e) => { e.stopPropagation(); close(t); }}
          ondblclick={(e) => e.stopPropagation()}
        >×</button>
      </div>
    {/each}
  </div>
  <button class="tool" title={addTitle} aria-label={addTitle} onclick={onadd}>
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
  </button>
  {#if duplicate}
    <button class="tool" title="Duplica la scheda attiva" aria-label="Duplica la scheda attiva" onclick={() => app.duplicateTab(kind, active)}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"
        ><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" /><path d="M10.5 3.5v-.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5" /></svg
      >
    </button>
  {/if}
  {@render tools?.()}
</div>

<style>
  .tabbar {
    flex-shrink: 0;
    display: flex;
    align-items: flex-end;
    gap: 2px;
    height: 36px;
    padding: 0 8px 0 6px;
    background: var(--sunken);
    border-bottom: 1px solid var(--line);
  }
  .tabs {
    display: flex;
    align-items: flex-end;
    gap: 2px;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
    height: 100%;
  }
  .tabs::-webkit-scrollbar {
    display: none;
  }
  .tab {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 29px;
    max-width: 200px;
    padding: 0 4px 0 10px;
    border: 1px solid transparent;
    border-bottom: 0;
    border-radius: 7px 7px 0 0;
    color: var(--muted);
    font-size: 13px;
    cursor: pointer;
    user-select: none;
    position: relative;
    top: 1px;
  }
  .tab:hover {
    color: var(--text);
    background: var(--hover);
  }
  .tab.active {
    color: var(--text);
    background: var(--panel);
    border-color: var(--line);
    font-weight: 500;
  }
  .tab:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .tab.over {
    box-shadow: inset 2px 0 0 var(--accent);
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .thumb {
    width: 16px;
    height: 16px;
    object-fit: cover;
    border-radius: 3px;
    flex-shrink: 0;
  }
  .strip {
    display: flex;
    width: 16px;
    height: 16px;
    border-radius: 3px;
    overflow: hidden;
    flex-shrink: 0;
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .strip i {
    flex: 1;
  }
  .strip i.none {
    border: 1px dashed var(--line-strong);
    border-radius: 3px;
  }
  .rename {
    font: inherit;
    color: var(--text);
    background: var(--bg);
    border: 1px solid var(--accent);
    border-radius: 4px;
    padding: 1px 4px;
    outline: none;
    min-width: 0;
    max-width: 150px;
  }
  .x {
    all: unset;
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border-radius: 4px;
    font-size: 15px;
    line-height: 1;
    color: var(--muted);
    opacity: 0;
    cursor: pointer;
  }
  .tab:hover .x,
  .tab.active .x {
    opacity: 1;
  }
  .x:hover {
    background: var(--btn-hover);
    color: var(--text);
  }
  .sep {
    flex-shrink: 0;
    align-self: center;
    width: 1px;
    height: 16px;
    margin: 0 5px;
    background: var(--line-strong);
  }
  .tool {
    flex-shrink: 0;
    align-self: center;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
  }
  .tool:hover {
    background: var(--hover);
    color: var(--text);
  }
</style>
