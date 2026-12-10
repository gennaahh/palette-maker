<script>
  // Exports the active palette or composition as CSS (custom properties), JSON or PNG:
  // preview, copy, download. source: 'palette' | 'composition'.
  import { app } from './state.svelte.js';
  import { toast } from './toast.svelte.js';
  import {
    buildCss,
    buildJson,
    buildCompositionCss,
    buildCompositionJson,
    downloadText,
    downloadBlob,
    renderPng,
    canvasBlob,
    slug,
    FORMATS,
    BACKGROUNDS,
  } from './paletteExport.js';

  let { open = $bindable(false), source = 'palette' } = $props();
  const isPal = $derived(source === 'palette');

  let dialog;
  let kind = $state('css'); // 'css' | 'json' | 'png'
  let labels = $state(true); // PNG: HEX and row names
  let background = $state('none'); // PNG: background
  let format = $state('hex');
  let avg = $state(true);
  let prefix = $state('');

  $effect(() => {
    if (open && !dialog.open) {
      prefix = isPal ? slug(app.palette?.name ?? 'palette') : slug(app.composition?.name ?? 'composition', 'composition');
      avg = app.showAvg;
      labels = app.showHex;
      dialog.showModal();
    } else if (!open && dialog.open) dialog.close();
  });

  const text = $derived.by(() => {
    if (!open || kind === 'png') return '';
    if (isPal) return kind === 'css' ? buildCss({ prefix, format, avg }) : buildJson({ prefix, avg });
    return kind === 'css' ? buildCompositionCss({ prefix, format }) : buildCompositionJson({ prefix });
  });
  const nColors = $derived(
    isPal ? app.columns.reduce((n, c) => n + c.colors.length + (avg ? 1 : 0), 0) : app.picks.length * (app.adjRows.length + 1)
  );

  // PNG: the canvas is redrawn on every option change; the preview is its data URL
  const png = $derived(open && kind === 'png' ? renderPng(source, { avg, labels, background }) : null);
  const pngUrl = $derived(png ? png.toDataURL('image/png') : '');
  const fileName = $derived(`${slug(prefix, isPal ? 'palette' : 'composition')}.${kind}`);

  async function copy() {
    if (kind === 'png') {
      try {
        const blob = await canvasBlob(png);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast.show('Image copied');
      } catch {
        toast.show('Copying images is not supported: use "Download"');
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast.show(kind === 'css' ? 'CSS copied' : 'JSON copied');
    } catch {
      toast.show('Copy failed: use "Download"');
    }
  }

  async function download() {
    const name = fileName;
    if (kind === 'png') downloadBlob(await canvasBlob(png), name);
    else downloadText(text, name, kind === 'css' ? 'text/css' : 'application/json');
    toast.show(`Downloaded ${name}`);
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<dialog bind:this={dialog} onclose={() => (open = false)} onclick={(e) => e.target === dialog && (open = false)}>
  <div class="inner">
    <header>
      <h2>{isPal ? 'Export palette' : 'Export composition'}</h2>
      <button class="icon ghost" aria-label="Close" onclick={() => (open = false)}>×</button>
    </header>
    <p class="lead">
      {#if isPal}
        {#if app.isFree}
          <b>{app.palette?.name}</b> — {app.columns.length} {app.columns.length === 1 ? 'base color' : 'base colors'}, {nColors} colors
        {:else}
          <b>{app.palette?.name}</b>{#if app.imageTab}&nbsp;· {app.imageTab.name}{/if} — {app.columns.length}
          {app.columns.length === 1 ? 'area' : 'areas'}, {nColors} colors
        {/if}
      {:else}
        <b>{app.composition?.name}</b> — {app.picks.length} {app.picks.length === 1 ? 'color' : 'colors'} ×
        {app.adjRows.length + 1} {app.adjRows.length ? 'rows' : 'row'}, {nColors} colors
      {/if}
    </p>

    <div class="opts">
      <div class="seg" role="radiogroup" aria-label="File format">
        <button role="radio" aria-checked={kind === 'css'} class:active={kind === 'css'} onclick={() => (kind = 'css')}>CSS</button>
        <button role="radio" aria-checked={kind === 'json'} class:active={kind === 'json'} onclick={() => (kind = 'json')}>JSON</button>
        <button role="radio" aria-checked={kind === 'png'} class:active={kind === 'png'} onclick={() => (kind = 'png')}>PNG</button>
      </div>
      {#if kind === 'png'}
        <div class="seg" role="radiogroup" aria-label="Background">
          {#each BACKGROUNDS as b}
            <button role="radio" aria-checked={background === b.id} class:active={background === b.id} onclick={() => (background = b.id)}>{b.label}</button>
          {/each}
        </div>
        <label class="check"><input type="checkbox" bind:checked={labels} /> {isPal ? 'HEX' : 'HEX and names'}</label>
      {/if}
      {#if kind === 'css'}
        <div class="seg" role="radiogroup" aria-label="Color format">
          {#each FORMATS as f}
            <button role="radio" aria-checked={format === f.id} class:active={format === f.id} onclick={() => (format = f.id)}>{f.label}</button>
          {/each}
        </div>
      {/if}
      <label class="field">
        <span>{kind === 'css' ? 'Prefix' : kind === 'json' ? 'Id' : 'File name'}</span>
        <input bind:value={prefix} spellcheck="false" aria-label={kind === 'png' ? 'File name' : 'Variable prefix'} />
      </label>
      {#if isPal}
        <label class="check"><input type="checkbox" bind:checked={avg} /> {app.isFree ? 'Base color' : 'Average color'}</label>
      {/if}
    </div>
    {#if kind === 'png'}
      <p class="hint">
        The grid as it appears{isPal ? '' : ', with the Base row and the variants'}, at double resolution ({png?.width} × {png?.height} px).
      </p>
    {:else if !isPal}
      {#if kind === 'css'}
        <p class="hint">Variables <code>--{slug(prefix, 'composition')}-<i>row</i>-<i>n</i></code>: <i>row</i> is "base" or the variant name, <i>n</i> the column.</p>
      {:else}
        <p class="hint">For each row (Base and variants): name, applied adjustments and colors in HEX, RGB and OKLCH, in column order.</p>
      {/if}
    {:else if kind === 'css'}
      {#if app.isFree}
        <p class="hint">Variables <code>--{slug(prefix)}-<i>color</i>-<i>n</i></code>, from the lightest tone (1) to the darkest{avg ? `, plus --${slug(prefix)}-<color>-base` : ''}.</p>
      {:else}
        <p class="hint">Variables <code>--{slug(prefix)}-<i>area</i>-<i>n</i></code>, from the lightest color (1) to the darkest{avg ? `, plus --${slug(prefix)}-<area>-avg` : ''}.</p>
      {/if}
    {:else if app.isFree}
      <p class="hint">For each base color{avg ? ' the color itself and' : ''} its tone scale, from lightest to darkest, in HEX, RGB and OKLCH.</p>
    {:else}
      <p class="hint">For each area: position on the image, colors in HEX, RGB and OKLCH with the share of the area they cover (%){avg ? ', average color' : ''}.</p>
    {/if}

    {#if kind === 'png'}
      <div class="preview"><img src={pngUrl} width={png ? png.width / 2 : undefined} alt="Preview of the exported image" /></div>
    {:else}
      <pre class="code">{text}</pre>
    {/if}

    <div class="actions">
      <button onclick={copy}>Copy</button>
      <button class="primary" onclick={download}>Download .{kind}</button>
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
  .preview {
    flex: 1;
    min-height: 160px;
    max-height: 46vh;
    overflow: auto;
    display: grid;
    place-items: center;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: repeating-conic-gradient(var(--checker-a) 0 25%, var(--checker-b) 0 50%) 0 0 / 16px 16px;
  }
  .preview img {
    /* the PNG is at double resolution: previewed at half, i.e. actual size */
    max-width: 100%;
    height: auto;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
