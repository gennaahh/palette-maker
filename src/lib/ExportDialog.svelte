<script>
  // Esporta la palette o la composizione attiva in CSS (variabili custom) o JSON:
  // anteprima, copia, download. source: 'palette' | 'composition'.
  import { app } from './state.svelte.js';
  import { toast } from './toast.svelte.js';
  import { buildCss, buildJson, buildCompositionCss, buildCompositionJson, downloadText, slug, FORMATS } from './paletteExport.js';

  let { open = $bindable(false), source = 'palette' } = $props();
  const isPal = $derived(source === 'palette');

  let dialog;
  let kind = $state('css'); // 'css' | 'json'
  let format = $state('hex');
  let avg = $state(true);
  let prefix = $state('');

  $effect(() => {
    if (open && !dialog.open) {
      prefix = isPal ? slug(app.palette?.name ?? 'palette') : slug(app.composition?.name ?? 'composizione', 'composizione');
      avg = app.showAvg;
      dialog.showModal();
    } else if (!open && dialog.open) dialog.close();
  });

  const text = $derived.by(() => {
    if (!open) return '';
    if (isPal) return kind === 'css' ? buildCss({ prefix, format, avg }) : buildJson({ prefix, avg });
    return kind === 'css' ? buildCompositionCss({ prefix, format }) : buildCompositionJson({ prefix });
  });
  const nColors = $derived(
    isPal ? app.columns.reduce((n, c) => n + c.colors.length + (avg ? 1 : 0), 0) : app.picks.length * (app.adjRows.length + 1)
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.show(kind === 'css' ? 'CSS copiato' : 'JSON copiato');
    } catch {
      toast.show('Copia non riuscita: usa "Scarica"');
    }
  }

  function download() {
    const name = `${slug(prefix, isPal ? 'palette' : 'composizione')}.${kind}`;
    downloadText(text, name, kind === 'css' ? 'text/css' : 'application/json');
    toast.show(`Scaricato ${name}`);
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<dialog bind:this={dialog} onclose={() => (open = false)} onclick={(e) => e.target === dialog && (open = false)}>
  <div class="inner">
    <header>
      <h2>{isPal ? 'Esporta palette' : 'Esporta composizione'}</h2>
      <button class="icon ghost" aria-label="Chiudi" onclick={() => (open = false)}>×</button>
    </header>
    <p class="lead">
      {#if isPal}
        <b>{app.palette?.name}</b>{#if app.imageTab}&nbsp;· {app.imageTab.name}{/if} — {app.columns.length}
        {app.columns.length === 1 ? 'area' : 'aree'}, {nColors} colori
      {:else}
        <b>{app.composition?.name}</b> — {app.picks.length} {app.picks.length === 1 ? 'colore' : 'colori'} ×
        {app.adjRows.length + 1} {app.adjRows.length ? 'righe' : 'riga'}, {nColors} colori
      {/if}
    </p>

    <div class="opts">
      <div class="seg" role="radiogroup" aria-label="Formato del file">
        <button role="radio" aria-checked={kind === 'css'} class:active={kind === 'css'} onclick={() => (kind = 'css')}>CSS</button>
        <button role="radio" aria-checked={kind === 'json'} class:active={kind === 'json'} onclick={() => (kind = 'json')}>JSON</button>
      </div>
      {#if kind === 'css'}
        <div class="seg" role="radiogroup" aria-label="Formato dei colori">
          {#each FORMATS as f}
            <button role="radio" aria-checked={format === f.id} class:active={format === f.id} onclick={() => (format = f.id)}>{f.label}</button>
          {/each}
        </div>
      {/if}
      <label class="field">
        <span>{kind === 'css' ? 'Prefisso' : 'Id'}</span>
        <input bind:value={prefix} spellcheck="false" aria-label="Prefisso delle variabili" />
      </label>
      {#if isPal}
        <label class="check"><input type="checkbox" bind:checked={avg} /> Colore medio</label>
      {/if}
    </div>
    {#if !isPal}
      {#if kind === 'css'}
        <p class="hint">Variabili <code>--{slug(prefix, 'composizione')}-<i>riga</i>-<i>n</i></code>: <i>riga</i> è "base" o il nome della variante, <i>n</i> la colonna.</p>
      {:else}
        <p class="hint">Per ogni riga (Base e varianti): nome, regolazioni applicate e colori in HEX, RGB e OKLCH, nell'ordine delle colonne.</p>
      {/if}
    {:else if kind === 'css'}
      <p class="hint">Variabili <code>--{slug(prefix)}-<i>area</i>-<i>n</i></code>, dal colore più chiaro (1) al più scuro{avg ? `, più --${slug(prefix)}-<area>-avg` : ''}.</p>
    {:else}
      <p class="hint">Per ogni area: posizione sull'immagine, colori in HEX, RGB e OKLCH con la quota dell'area che occupano (%){avg ? ', colore medio' : ''}.</p>
    {/if}

    <pre class="code">{text}</pre>

    <div class="actions">
      <button onclick={copy}>Copia</button>
      <button class="primary" onclick={download}>Scarica .{kind}</button>
    </div>
  </div>
</dialog>

<style>
  dialog {
    width: min(720px, calc(100vw - 48px));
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
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 18px 20px 16px;
    max-height: calc(100vh - 82px);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  h2 {
    margin: 0;
    font-size: 17px;
  }
  .icon {
    font-size: 20px;
    line-height: 1;
    padding: 2px 9px;
  }
  .lead,
  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
  }
  .lead b {
    color: var(--text);
    font-weight: 600;
  }
  code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    color: var(--text);
  }
  .opts {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px 14px;
  }
  .seg {
    display: flex;
    padding: 3px;
    gap: 2px;
    border-radius: 8px;
    background: var(--sunken);
    border: 1px solid var(--line);
  }
  .seg button {
    padding: 4px 11px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--muted);
    font-size: 13px;
  }
  .seg button:hover {
    color: var(--text);
  }
  .seg button.active {
    background: var(--active);
    box-shadow: var(--active-shadow);
    color: var(--text);
  }
  .field {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--muted);
    font-size: 13px;
  }
  .field input {
    width: 150px;
    font: 13px ui-monospace, SFMono-Regular, Menlo, monospace;
    color: var(--text);
    background: var(--bg);
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    padding: 5px 8px;
    outline: none;
  }
  .field input:focus {
    border-color: var(--accent);
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 13px;
    cursor: pointer;
  }
  .code {
    flex: 1;
    min-height: 160px;
    max-height: 46vh;
    overflow: auto;
    margin: 0;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--sunken);
    font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace;
    white-space: pre;
    user-select: text;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
