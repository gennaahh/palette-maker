<script>
  // Genera i colori base di una palette libera: da un'armonia (a partire da un colore base),
  // casuali, oppure da codici HEX incollati. Aggiunge in fondo o sostituisce i colori attuali.
  import { app } from './state.svelte.js';
  import { HARMONIES, harmony, randomHex, normalizeHex, parseHexList, mulberry32, colorFromHex } from './color.js';

  let { open = $bindable(false) } = $props();

  let dialog;
  let mode = $state('harmony'); // 'harmony' | 'codes'
  let scheme = $state('analogous');
  let base = $state('#4a68e0');
  let hexDraft = $state('#4a68e0');
  let count = $state(5);
  let seed = $state(1);
  let codes = $state('');

  const def = $derived(HARMONIES.find((h) => h.id === scheme));

  $effect(() => {
    if (open && !dialog.open) {
      // parte dal colore selezionato nella palette, se c'è
      const sel = app.bases.find((b) => b.id === app.selectedAreaId) ?? app.bases[0];
      setBase(sel?.hex ?? randomHex());
      seed = (Math.random() * 2 ** 32) >>> 0;
      dialog.showModal();
    } else if (!open && dialog.open) dialog.close();
  });

  function setBase(hex) {
    base = hex;
    hexDraft = hex;
  }

  function onHexInput(v) {
    hexDraft = v;
    const hex = normalizeHex(v);
    if (hex) base = hex;
  }

  const result = $derived.by(() => {
    if (mode === 'codes') return parseHexList(codes).slice(0, 64);
    return harmony(scheme, base, def?.n ?? count, mulberry32(seed));
  });

  const hasColors = $derived(app.bases.length > 0);

  function apply(replace) {
    if (!result.length) return;
    app.addBases(result, replace);
    open = false;
  }

  const light = (hex) => colorFromHex(hex).L > 0.68;
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<dialog bind:this={dialog} onclose={() => (open = false)} onclick={(e) => e.target === dialog && (open = false)}>
  <div class="inner">
    <header>
      <h2>Genera colori</h2>
      <button class="icon ghost" aria-label="Chiudi" onclick={() => (open = false)}>×</button>
    </header>
    <p class="lead">
      <b>{app.palette?.name}</b> — {app.bases.length} {app.bases.length === 1 ? 'colore' : 'colori'}. Ogni colore diventa una colonna di toni.
    </p>

    <div class="seg" role="radiogroup" aria-label="Origine dei colori">
      <button role="radio" aria-checked={mode === 'harmony'} class:active={mode === 'harmony'} onclick={() => (mode = 'harmony')}>Armonia</button>
      <button role="radio" aria-checked={mode === 'codes'} class:active={mode === 'codes'} onclick={() => (mode = 'codes')}>Codici HEX</button>
    </div>

    {#if mode === 'harmony'}
      <div class="schemes" role="radiogroup" aria-label="Armonia">
        {#each HARMONIES as h}
          <button role="radio" aria-checked={scheme === h.id} class:active={scheme === h.id} onclick={() => (scheme = h.id)}>{h.label}</button>
        {/each}
      </div>
      <div class="opts">
        {#if def?.base}
          <div class="field">
            <span>Colore base</span>
            <label class="picker" style:background={base} title="Scegli il colore base">
              <input type="color" value={base} oninput={(e) => setBase(e.currentTarget.value)} aria-label="Colore base" />
            </label>
            <input class="hex" value={hexDraft} oninput={(e) => onHexInput(e.currentTarget.value)} onblur={() => (hexDraft = base)} spellcheck="false" aria-label="HEX del colore base" />
          </div>
        {/if}
        {#if def?.count}
          <label class="slider">
            <span>Colori</span>
            <input type="range" min="2" max="12" bind:value={count} />
            <output>{count}</output>
          </label>
        {/if}
        <button class="small" onclick={() => (def?.base ? setBase(randomHex()) : (seed = (seed + 0x9e3779b9) >>> 0))} title={def?.base ? 'Colore base casuale' : 'Altri colori casuali'}>
          {def?.base ? 'Base casuale' : 'Rigenera'}
        </button>
      </div>
    {:else}
      <textarea
        bind:value={codes}
        rows="4"
        spellcheck="false"
        placeholder="Incolla uno o più codici, per esempio: #264653, #2a9d8f, e9c46a, #f4a261"
        aria-label="Codici HEX"
      ></textarea>
      <p class="hint">Si leggono tutti i codici HEX nel testo (#rgb, #rrggbb o rrggbb), separati da spazi, virgole o a capo.</p>
    {/if}

    <div class="preview" aria-label="Anteprima">
      {#each result as hex, i (i)}
        <span class="chip" class:light={light(hex)} style:background={hex}>{hex.toUpperCase()}</span>
      {:else}
        <span class="empty">Nessun colore</span>
      {/each}
    </div>

    <div class="actions">
      <button onclick={() => (open = false)}>Annulla</button>
      {#if hasColors}
        <button disabled={!result.length} onclick={() => apply(true)} title="Sostituisce i colori della palette">Sostituisci</button>
      {/if}
      <button class="primary" disabled={!result.length} onclick={() => apply(false)}>
        {hasColors ? 'Aggiungi in fondo' : 'Crea'}
      </button>
    </div>
  </div>
</dialog>

<style>
  dialog {
    width: min(620px, calc(100vw - 48px));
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
    gap: 14px;
    padding: 18px 20px 16px;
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
  .seg {
    align-self: flex-start;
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
  .schemes {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .schemes button {
    padding: 4px 11px;
    border: 1px solid var(--line-strong);
    border-radius: 999px;
    background: transparent;
    color: var(--muted);
    font-size: 13px;
  }
  .schemes button:hover {
    color: var(--text);
    background: var(--hover);
  }
  .schemes button.active {
    color: var(--on-accent);
    background: var(--accent);
    border-color: var(--accent);
  }
  .opts {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px 18px;
    min-height: 32px;
  }
  .field,
  .slider {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--muted);
    font-size: 13px;
  }
  .slider input {
    width: 120px;
  }
  .slider output {
    min-width: 20px;
    color: var(--text);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .picker {
    position: relative;
    width: 30px;
    height: 26px;
    border-radius: 6px;
    box-shadow: inset 0 0 0 1px var(--line-strong);
    cursor: pointer;
  }
  .picker:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .picker input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
    padding: 0;
    border: 0;
  }
  .hex,
  textarea {
    font: 13px ui-monospace, SFMono-Regular, Menlo, monospace;
    color: var(--text);
    background: var(--bg);
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    padding: 5px 8px;
    outline: none;
  }
  .hex {
    width: 90px;
  }
  textarea {
    resize: vertical;
    line-height: 1.5;
  }
  .hex:focus,
  textarea:focus {
    border-color: var(--accent);
  }
  .preview {
    display: flex;
    flex-wrap: wrap;
    min-height: 56px;
    border-radius: 8px;
    overflow: hidden;
    border: 1px solid var(--line);
  }
  .chip {
    flex: 1 0 64px;
    min-height: 56px;
    display: flex;
    align-items: flex-end;
    padding: 6px 8px;
    font: 11px ui-monospace, SFMono-Regular, Menlo, monospace;
    color: rgb(255 255 255 / 0.9);
  }
  .chip.light {
    color: rgb(0 0 0 / 0.72);
  }
  .empty {
    margin: auto;
    color: var(--muted);
    font-size: 13px;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
