<script>
  import ImageStage from './lib/ImageStage.svelte';
  import PaletteGrid from './lib/PaletteGrid.svelte';
  import Composer from './lib/Composer.svelte';
  import Split from './lib/Split.svelte';
  import { app, LAYOUTS } from './lib/state.svelte.js';
  import { theme } from './lib/theme.svelte.js';
  import { projects } from './lib/projects.svelte.js';
  import { toast } from './lib/toast.svelte.js';
  import { imageFromBlob } from './lib/imageio.js';
  import Sidebar from './lib/Sidebar.svelte';
  import InfoButton from './lib/InfoButton.svelte';
  import PresetsDialog from './lib/PresetsDialog.svelte';
  import Tabs from './lib/Tabs.svelte';
  import ExportDialog from './lib/ExportDialog.svelte';
  import GenerateDialog from './lib/GenerateDialog.svelte';
  import { harmony } from './lib/color.js';
  import { history } from './lib/history.svelte.js';
  import { presets, jsonFormat, PRESET_FORMAT } from './lib/presets.svelte.js';
  import { onMount } from 'svelte';

  const THEME_LABEL = { auto: 'Auto', light: 'Chiaro', dark: 'Scuro' };
  const THEME_NEXT = { auto: 'chiaro', light: 'scuro', dark: 'automatico' };

  let dragOver = $state(false);
  let fileInput;
  let ready = $state(false);
  let exportOpen = $state(false);
  let exportSource = $state('palette');
  let generateOpen = $state(false);

  // riapre l'ultimo progetto e attiva il salvataggio automatico
  onMount(async () => {
    await projects.init();
    history.init();
    ready = true;
  });

  const showsImage = $derived(app.layout === 'full' || app.layout === 'select');

  // layout e dimensioni delle sezioni restano salvati nel browser
  $effect(() => {
    JSON.stringify(app.sizes);
    app.layout;
    app.saveUi();
  });

  async function loadBlob(blob, name = 'immagine') {
    if (!blob || !blob.type.startsWith('image/')) return;
    let image;
    try {
      image = await imageFromBlob(blob, name);
    } catch {
      toast.show('Impossibile leggere questa immagine');
      return;
    }
    app.setImage(image);
    // con una nuova immagine serve vederla per selezionare le aree
    if (!showsImage) app.layout = 'full';
  }

  // più immagini insieme: ognuna in una scheda
  async function loadFiles(files) {
    for (const f of files) if (f.type.startsWith('image/')) await loadBlob(f, f.name);
  }

  function onFile(e) {
    loadFiles([...(e.currentTarget.files ?? [])]);
    e.currentTarget.value = '';
  }

  function openCompositionExport() {
    exportSource = 'composition';
    exportOpen = true;
  }

  // palette creata da zero, senza immagine: parte da qualche colore casuale ben accordato
  function newFreePalette(fromStart = false) {
    app.addFreePalette(harmony('random', null, 5));
    // dalla schermata iniziale non serve il pannello dell'immagine
    if (fromStart && showsImage) app.layout = 'colors';
    else if (app.layout === 'compose') app.layout = 'colors';
  }

  // lavorare sull'immagine riporta alla palette dell'immagine
  function onStagePointer() {
    if (app.isFree) app.selectImage(app.activeImageId);
  }

  function addImageTab() {
    app.addImageTab();
    if (!showsImage) app.layout = 'full';
  }

  // file trascinati sulla pagina: un .json importa progetti, un'immagine va nel progetto aperto
  async function onDrop(e) {
    e.preventDefault();
    dragOver = false;
    const files = [...(e.dataTransfer?.files ?? [])];
    const json = files.filter((f) => /\.json$/i.test(f.name) || f.type === 'application/json');
    if (json.length) {
      // ogni file va al suo importatore in base al formato
      const presetFiles = [], projectFiles = [];
      for (const f of json) ((await jsonFormat(f)) === PRESET_FORMAT ? presetFiles : projectFiles).push(f);
      if (presetFiles.length && (await presets.importFiles(presetFiles))) presets.open = true;
      if (projectFiles.length && (await projects.importFiles(projectFiles))) projects.open = true;
      return;
    }
    loadFiles(files);
  }

  function onPaste(e) {
    const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'));
    if (item) loadBlob(item.getAsFile(), 'dagli appunti');
  }

  // Alt+1…9: scheda N della sezione sotto il puntatore (Alt+9 = ultima)
  const PANE_KIND = { image: 'image', palette: 'palette', composer: 'composition' };
  function switchTab(e) {
    const n = /^Digit([1-9])$/.exec(e.code)?.[1];
    if (!n) return false;
    let kind = PANE_KIND[app.hoverPane];
    if (kind === 'image' && !showsImage) kind = app.layout === 'compose' ? 'composition' : 'palette';
    if (kind === 'palette' && app.layout === 'compose') kind = 'composition';
    const list = app.tabsOf(kind);
    const t = n === '9' ? list[list.length - 1] : list[n - 1];
    if (t) app.selectTab(kind, t.id);
    return true;
  }

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const MOD = isMac ? '⌘' : 'Ctrl';
  // nei campi di testo Ctrl+Z resta quello del browser
  const isTextField = (el) =>
    el instanceof HTMLTextAreaElement || el?.isContentEditable || (el instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button'].includes(el.type));

  function undo() {
    if (!history.undo()) toast.show('Niente da annullare', 1200);
  }
  function redo() {
    if (!history.redo()) toast.show('Niente da ripetere', 1200);
  }

  function onKey(e) {
    const mod = isMac ? e.metaKey : e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && !e.altKey && (k === 'z' || (k === 'y' && !isMac)) && ready && !isTextField(e.target) && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      if (k === 'y' || e.shiftKey) redo();
      else undo();
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && app.hasWork && switchTab(e)) {
      e.preventDefault();
      return;
    }
    if (e.target instanceof HTMLInputElement) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && app.selectedAreaId != null && (app.isFree ? app.layout !== 'compose' : showsImage)) {
      e.preventDefault();
      app.removeArea(app.selectedAreaId);
    } else if (e.key === 'Escape') {
      if (projects.open) projects.open = false;
      else app.selectedAreaId = null;
    }
  }

  // immagine di esempio generata al volo, per provare senza caricare nulla
  function loadSample() {
    const w = 1200, h = 800;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    let gr = g.createLinearGradient(0, 0, 0, h * 0.6);
    gr.addColorStop(0, '#1b1f4b');
    gr.addColorStop(0.45, '#7b3f8c');
    gr.addColorStop(0.75, '#ef6f6c');
    gr.addColorStop(1, '#ffcf87');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    gr = g.createRadialGradient(820, 440, 10, 820, 440, 150);
    gr.addColorStop(0, '#fff6d5');
    gr.addColorStop(0.35, '#ffd36e');
    gr.addColorStop(1, 'rgba(255,160,80,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    gr = g.createLinearGradient(0, h * 0.58, 0, h);
    gr.addColorStop(0, '#2f6f8f');
    gr.addColorStop(1, '#0b2233');
    g.fillStyle = gr;
    g.fillRect(0, h * 0.58, w, h);
    const hill = (y0, amp, freq, color) => {
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 10) g.lineTo(x, y0 + Math.sin(x * freq) * amp + Math.sin(x * freq * 2.7) * amp * 0.4);
      g.lineTo(w, h);
      g.fillStyle = color;
      g.fill();
    };
    hill(560, 26, 0.006, '#3d2c4f');
    hill(640, 34, 0.004, '#1f4d3a');
    hill(720, 22, 0.009, '#17301f');
    c.toBlob((b) => loadBlob(b, 'esempio'), 'image/png');
  }

  async function copyText(text, message) {
    try {
      await navigator.clipboard.writeText(text.toUpperCase());
      toast.show(message ?? `Copiato ${text.toUpperCase()}`);
    } catch {
      toast.show(text.toUpperCase());
    }
  }
</script>

<svelte:window onkeydown={onKey} onpaste={onPaste} />

<input bind:this={fileInput} type="file" accept="image/*" multiple hidden onchange={onFile} />

{#snippet dropZone()}
  <div class="drop">
    <div class="step">Passo 1 · opzionale</div>
    <h1>Carica un'immagine</h1>
    <p>Trascinala qui, incollala con <kbd>Ctrl</kbd>+<kbd>V</kbd> oppure sceglila dal disco.</p>
    <div class="row">
      <button class="primary" onclick={() => fileInput.click()}>Scegli immagine…</button>
      <button class="ghost" onclick={loadSample}>Usa un'immagine di esempio</button>
    </div>
    <div class="or"><span>oppure</span></div>
    <button class="ghost" onclick={() => newFreePalette(!app.hasWork)}>Crea una palette da zero</button>
    <p class="sub">Scegli i colori a mano, da un'armonia o incollando dei codici HEX: ognuno diventa una scala di toni.</p>
  </div>
{/snippet}

{#snippet imagePane()}
  <section class="canvas-pane" onpointerenter={() => (app.hoverPane = 'image')}>
    <Tabs kind="image" label="Immagini" addTitle="Nuova scheda immagine" thumbs onadd={addImageTab} />
    {#if !app.image}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="stage-area empty-pane"
        class:over={dragOver}
        ondragover={(e) => { e.preventDefault(); dragOver = true; }}
        ondragleave={() => (dragOver = false)}
        ondrop={onDrop}
      >
        {@render dropZone()}
      </div>
    {:else}
      <div class="stage-area" onpointerdowncapture={onStagePointer}>
        {#key app.activeImageId}
          <ImageStage
            src={app.image.src}
            imgW={app.image.w}
            imgH={app.image.h}
            bind:areas={app.areas}
            bind:selectedId={app.selectedAreaId}
            onremove={(id) => app.removeArea(id)}
            newId={app.newId}
            bind:zoom={app.zoom}
          />
        {/key}
        <InfoButton />
      </div>
    {/if}
  </section>
{/snippet}

{#snippet palettePane()}
  <section class="palette-pane" onpointerenter={() => (app.hoverPane = 'palette')}>
    <Tabs
      kind="palette"
      label="Palette"
      addTitle="Nuova palette sull'immagine attiva"
      thumbs={app.images.length > 1}
      duplicate
      onadd={() => app.addPalette()}
    >
      {#snippet tools()}
        <button class="tab-tool" title="Nuova palette da zero, senza immagine" aria-label="Nuova palette da zero" onclick={() => newFreePalette()}>
          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"
            ><rect x="1.5" y="3.5" width="3.5" height="9" rx="1" /><rect x="6.25" y="3.5" width="3.5" height="9" rx="1" /><path d="M13 5.5v5M10.5 8h5" stroke-linecap="round" /></svg
          >
        </button>
      {/snippet}
    </Tabs>
    <div class="pane-bar">
      {#if app.isFree}
        <span class="muted">{app.bases.length} {app.bases.length === 1 ? 'colore' : 'colori'}</span>
        <button class="small" onclick={() => (generateOpen = true)} title="Colori da un'armonia, casuali o da codici HEX">Genera…</button>
      {:else}
        <span class="muted">{app.columns.length} {app.columns.length === 1 ? 'area' : 'aree'}</span>
      {/if}
      <div class="spacer"></div>
      <label class="slider">
        <span>{app.isFree ? 'Toni per colore' : 'Colori per area'}</span>
        <input type="range" min="1" max="16" bind:value={app.rows} />
        <output>{app.rows}</output>
      </label>
      <label class="check" title={app.isFree ? 'Mostra la riga dei colori base' : 'Mostra la riga dei colori medi'}>
        <input type="checkbox" bind:checked={app.showAvg} />
        {app.isFree ? 'Base' : 'Media'}
      </label>
      <button class="small" disabled={!app.columns.length} onclick={() => { exportSource = 'palette'; exportOpen = true; }} title="Esporta la palette in CSS o JSON">Esporta</button>
    </div>
    <div class="grid-wrap">
      {#if app.columns.length}
        <PaletteGrid oncopy={copyText} />
      {:else}
        <div class="placeholder">
          {#if app.isFree}
            <div>
              Questa palette non ha ancora colori.<br />Aggiungine uno e sceglilo con il selettore, oppure generali da un'armonia o da codici HEX.
              <div class="row ph-actions">
                <button onclick={() => app.addBase()}>Aggiungi colore</button>
                <button class="primary" onclick={() => (generateOpen = true)}>Genera…</button>
              </div>
            </div>
          {:else if !app.image}
            Questa palette appartiene a <b>{app.imageTab?.name}</b>, che non ha ancora un'immagine.<br />Caricane una e seleziona delle aree per estrarne i colori.
          {:else if showsImage}
            Seleziona una o più aree sull'immagine:<br />per ognuna comparirà qui una colonna di colori, ordinati a gradiente.
          {:else}
            Nessuna area selezionata.<br />Passa al layout <button class="link" onclick={() => (app.layout = 'full')}>Completo</button> per selezionarle sull'immagine.
          {/if}
        </div>
      {/if}
    </div>
  </section>
{/snippet}

{#snippet composerPane()}
  <Composer oncopy={copyText} onexport={openCompositionExport} />
{/snippet}

{#snippet paletteAndComposer()}
  <Split dir="col" bind:ratio={app.sizes.full.side} onreset={() => app.resetSize('full', 'side')} first={palettePane} second={composerPane} />
{/snippet}

<div class="app">
  <header>
    <button
      class="ghost small sidebar-toggle"
      class:active={projects.open}
      onclick={() => (projects.open = !projects.open)}
      title="Progetti salvati"
      aria-expanded={projects.open}
    >
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"
        ><rect x="2.5" y="3.5" width="15" height="13" rx="2" /><path d="M7.5 3.5v13" /></svg
      >
      Progetti
    </button>
    <div class="brand">
      <span class="logo" title="Palette Maker"><i></i><i></i><i></i><i></i></span>
      {#if !app.hasWork}
        Palette Maker
      {:else}
        <input
          class="pname"
          bind:value={app.projectName}
          onblur={() => !app.projectName.trim() && (app.projectName = 'Senza titolo')}
          onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          aria-label="Nome del progetto"
          title="Nome del progetto · clic per rinominare"
          size={Math.max(8, Math.min(28, app.projectName.length + 1))}
        />
      {/if}
    </div>

    {#if app.hasWork}
      <div class="history">
        <button class="ghost small" onclick={undo} disabled={!history.canUndo} title="Annulla ({MOD}+Z)" aria-label="Annulla">
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"
            ><path d="M7.5 5 4 8.5 7.5 12" /><path d="M4.5 8.5h7a4 4 0 0 1 0 8H9" /></svg
          >
        </button>
        <button class="ghost small" onclick={redo} disabled={!history.canRedo} title="Ripeti ({MOD}+Shift+Z{isMac ? '' : ' o Ctrl+Y'})" aria-label="Ripeti">
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"
            ><path d="M12.5 5 16 8.5 12.5 12" /><path d="M15.5 8.5h-7a4 4 0 0 0 0 8H11" /></svg
          >
        </button>
      </div>
      <div class="layouts" role="radiogroup" aria-label="Layout della pagina">
        {#each LAYOUTS as l}
          <button
            role="radio"
            aria-checked={app.layout === l.id}
            class:active={app.layout === l.id}
            title={l.title}
            onclick={() => (app.layout = l.id)}
          >
            <span class="lay-icon {l.id}" aria-hidden="true"><i></i><i></i><i></i></span>
            {l.label}
          </button>
        {/each}
      </div>

      <div class="actions">
        <label class="check">
          <input type="checkbox" bind:checked={app.showHex} />
          Mostra HEX
        </label>
        {#if app.areas.length && showsImage}
          <button class="ghost" onclick={() => { app.areas = []; app.selectedAreaId = null; }}>Cancella aree</button>
        {/if}
        <button onclick={() => fileInput.click()} title={app.image ? 'Le immagini caricate si aprono in nuove schede' : 'Carica nella scheda immagine attiva'}>
          {app.image ? 'Aggiungi immagine' : 'Carica immagine'}
        </button>
      </div>
    {/if}

    <button
      class="theme ghost small"
      class:alone={!app.hasWork}
      onclick={() => theme.cycle()}
      title="Tema: {THEME_LABEL[theme.mode].toLowerCase()}{theme.mode === 'auto' ? ' (segue il sistema)' : ''} — clic per passare a {THEME_NEXT[theme.mode]}"
      aria-label="Tema: {THEME_LABEL[theme.mode]}. Clic per passare a {THEME_NEXT[theme.mode]}"
    >
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
        {#if theme.mode === 'light'}
          <circle cx="10" cy="10" r="3.6" fill="currentColor" />
          <g stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
            <path d="M10 1.8v2M10 16.2v2M1.8 10h2M16.2 10h2M4.2 4.2l1.4 1.4M14.4 14.4l1.4 1.4M4.2 15.8l1.4-1.4M14.4 5.6l1.4-1.4" />
          </g>
        {:else if theme.mode === 'dark'}
          <path d="M16.5 12.3A7 7 0 0 1 7.7 3.5a7 7 0 1 0 8.8 8.8z" fill="currentColor" />
        {:else}
          <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.6" />
          <path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor" />
        {/if}
      </svg>
      {THEME_LABEL[theme.mode]}
    </button>
  </header>

  {#if !ready}
    <main></main>
  {:else if !app.hasWork}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <main
      class="empty"
      class:over={dragOver}
      ondragover={(e) => { e.preventDefault(); dragOver = true; }}
      ondragleave={() => (dragOver = false)}
      ondrop={onDrop}
    >
      {@render dropZone()}
    </main>
  {:else}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <main class="work" ondragover={(e) => e.preventDefault()} ondrop={onDrop}>
      {#if app.layout === 'full'}
        <Split bind:ratio={app.sizes.full.main} min={0.2} onreset={() => app.resetSize('full', 'main')} first={imagePane} second={paletteAndComposer} />
      {:else if app.layout === 'select'}
        <Split bind:ratio={app.sizes.select.main} min={0.2} onreset={() => app.resetSize('select', 'main')} first={imagePane} second={palettePane} />
      {:else if app.layout === 'colors'}
        <Split bind:ratio={app.sizes.colors.main} min={0.15} onreset={() => app.resetSize('colors', 'main')} first={palettePane} second={composerPane} />
      {:else}
        <Composer oncopy={copyText} onexport={openCompositionExport} />
      {/if}
    </main>
  {/if}

  {#if projects.open}
    <Sidebar />
  {/if}

  <PresetsDialog />
  <ExportDialog bind:open={exportOpen} source={exportSource} />
  <GenerateDialog bind:open={generateOpen} />

  {#if toast.message}
    <div class="toast" role="status">{toast.message}</div>
  {/if}
</div>

<style>
  .app {
    height: 100vh;
    display: flex;
    flex-direction: column;
  }
  header {
    height: 56px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 20px;
    padding: 0 20px;
    border-bottom: 1px solid var(--line);
    background: var(--panel);
  }
  .sidebar-toggle {
    display: flex;
    align-items: center;
    gap: 7px;
    margin-left: -8px;
  }
  .sidebar-toggle.active {
    background: var(--active);
    box-shadow: var(--active-shadow);
  }
  .pname {
    font: inherit;
    font-weight: 500;
    color: var(--text);
    background: transparent;
    border: 1px solid transparent;
    border-radius: 6px;
    padding: 3px 6px;
    margin-left: -6px;
    outline: none;
    max-width: 240px;
    text-overflow: ellipsis;
  }
  .pname:hover {
    border-color: var(--line-strong);
  }
  .pname:focus {
    border-color: var(--accent);
    background: var(--bg);
  }
  header :global(button),
  header label {
    white-space: nowrap;
  }
  .brand {
    white-space: nowrap;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 650;
    letter-spacing: -0.01em;
  }
  .logo {
    display: grid;
    grid-template-columns: 1fr 1fr;
    width: 20px;
    height: 20px;
    border-radius: 5px;
    overflow: hidden;
  }
  .logo i:nth-child(1) { background: #e76f51; }
  .logo i:nth-child(2) { background: #f4a261; }
  .logo i:nth-child(3) { background: #2a9d8f; }
  .logo i:nth-child(4) { background: #264653; }
  .slider {
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--muted);
  }
  .slider input {
    width: 140px;
  }
  .slider output {
    min-width: 22px;
    color: var(--text);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    cursor: pointer;
    white-space: nowrap;
  }
  .actions .check {
    margin-right: 8px;
  }
  .theme {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 84px;
    justify-content: center;
  }
  .theme.alone {
    margin-left: auto;
  }
  .actions {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  main {
    flex: 1;
    min-height: 0;
  }
  .empty {
    display: grid;
    place-items: center;
    padding: 40px;
  }
  .drop {
    width: min(620px, 100%);
    padding: 56px 48px;
    border: 2px dashed var(--line-strong);
    border-radius: 16px;
    text-align: center;
    transition: border-color 0.15s, background 0.15s;
  }
  .empty-pane {
    display: grid;
    place-items: center;
    padding: 24px;
    background: var(--bg);
  }
  .empty.over .drop,
  .empty-pane.over .drop {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  .step {
    color: var(--accent);
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  h1 {
    margin: 8px 0 10px;
    font-size: 28px;
    letter-spacing: -0.02em;
  }
  .drop p {
    color: var(--muted);
    margin: 0 0 28px;
  }
  .row {
    display: flex;
    justify-content: center;
    gap: 10px;
  }
  .or {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 26px 0 18px;
    color: var(--muted);
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  .or::before,
  .or::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--line);
  }
  .drop .sub {
    margin: 10px 0 0;
    font-size: 13px;
  }
  .ph-actions {
    margin-top: 16px;
  }
  .tab-tool {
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
  .tab-tool:hover {
    background: var(--hover);
    color: var(--text);
  }

  .work {
    display: flex;
  }
  .canvas-pane {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .stage-area {
    flex: 1;
    min-height: 0;
    position: relative;
    background: repeating-conic-gradient(var(--checker-a) 0 25%, var(--checker-b) 0 50%) 0 0 / 24px 24px;
  }
  .palette-pane {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    background: var(--panel);
  }
  .pane-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 16px;
    padding: 10px 20px;
    min-height: 50px;
  }
  .spacer {
    flex: 1;
  }
  .link {
    all: unset;
    color: var(--accent);
    cursor: pointer;
    text-decoration: underline;
  }

  .history {
    display: flex;
    gap: 2px;
    margin-left: -10px;
  }
  .history button {
    display: grid;
    place-items: center;
    padding: 5px 7px;
  }
  .layouts {
    display: flex;
    padding: 3px;
    gap: 2px;
    border-radius: 9px;
    background: var(--sunken);
    border: 1px solid var(--line);
  }
  .layouts button {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 5px 11px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font-size: 13px;
  }
  .layouts button:hover {
    color: var(--text);
    background: var(--hover);
  }
  .layouts button.active {
    background: var(--active);
    box-shadow: var(--active-shadow);
    color: var(--text);
  }
  /* mini icona del layout: immagine, palette, composizione */
  .lay-icon {
    display: grid;
    width: 18px;
    height: 13px;
    gap: 1.5px;
    grid-template-columns: 1fr 1fr;
    grid-template-rows: 1fr 1fr;
  }
  .lay-icon i {
    border-radius: 1.5px;
    background: currentColor;
    opacity: 0.85;
  }
  .lay-icon.full i:nth-child(1) { grid-row: 1 / 3; }
  .lay-icon.select i:nth-child(1) { grid-row: 1 / 3; }
  .lay-icon.select i:nth-child(2) { grid-row: 1 / 3; }
  .lay-icon.select i:nth-child(3) { display: none; }
  .lay-icon.colors i:nth-child(1) { grid-row: 1 / 3; opacity: 0.45; }
  .lay-icon.colors i:nth-child(2) { grid-row: 1 / 3; }
  .lay-icon.colors i:nth-child(3) { display: none; }
  .lay-icon.compose i:nth-child(1) { grid-column: 1 / 3; grid-row: 1 / 3; }
  .lay-icon.compose i:nth-child(n + 2) { display: none; }
  .muted {
    color: var(--muted);
    font-weight: 400;
    font-size: 13px;
  }
  .grid-wrap {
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

  .toast {
    z-index: 30;
    position: fixed;
    bottom: 24px;
    right: 24px;
    padding: 10px 16px;
    border-radius: 8px;
    background: var(--toast-bg);
    color: var(--toast-text);
    font-weight: 500;
    box-shadow: 0 8px 30px rgb(0 0 0 / 0.4);
  }
</style>
