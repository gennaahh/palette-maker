<script>
  // Pulsante "i" nell'angolo dell'immagine: apre l'elenco dei comandi.
  let open = $state(false);
  let root;

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const mod = isMac ? '⌘' : 'Ctrl';

  const COMMANDS = [
    ['Trascina sull\'immagine', 'crea un\'area'],
    ['Trascina un\'area', 'spostala'],
    ['Trascina un angolo', 'ridimensiona l\'area selezionata'],
    ['Canc / ⌫', 'elimina l\'area selezionata'],
    ['Esc', 'deseleziona'],
    [`${mod} + rotellina`, 'zoom sul punto del cursore'],
    ['Spazio + trascina', 'sposta la vista ingrandita'],
    ['Tasto centrale + trascina', 'sposta la vista ingrandita'],
    [`${mod} + V`, 'incolla un\'immagine (in una nuova scheda)'],
    [`${mod} + Z`, 'annulla'],
    [isMac ? '⌘ + Shift + Z' : 'Ctrl + Shift + Z / Ctrl + Y', 'ripeti'],
    ['Alt + 1…9', 'scheda N della sezione sotto il puntatore'],
    ['Doppio clic su una scheda', 'rinominala'],
    ['Clic centrale su una scheda', 'chiudila'],
  ];

  function onWindowDown(e) {
    if (open && !root.contains(e.target)) open = false;
  }
</script>

<svelte:window onpointerdown={onWindowDown} onkeydown={(e) => e.key === 'Escape' && (open = false)} />

<div class="info" bind:this={root}>
  {#if open}
    <div class="pop" role="dialog" aria-label="Comandi">
      <div class="head">Comandi</div>
      <dl>
        {#each COMMANDS as [key, desc]}
          <dt>{key}</dt>
          <dd>{desc}</dd>
        {/each}
      </dl>
    </div>
  {/if}
  <button class="btn" class:active={open} onclick={() => (open = !open)} aria-expanded={open} aria-label="Comandi disponibili" title="Comandi">i</button>
</div>

<style>
  .info {
    position: absolute;
    left: 12px;
    bottom: 12px;
    z-index: 3;
  }
  .btn {
    all: unset;
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    cursor: pointer;
    font: italic 700 14px/1 Georgia, serif;
    color: var(--text);
    background: var(--overlay);
    border: 1px solid var(--line);
    box-shadow: 0 4px 16px var(--shadow);
  }
  .btn:hover,
  .btn.active {
    border-color: var(--accent);
    color: var(--accent);
  }
  .pop {
    position: absolute;
    left: 0;
    bottom: 40px;
    width: max-content;
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--panel);
    border: 1px solid var(--line);
    box-shadow: 0 10px 40px var(--shadow);
  }
  .head {
    font-weight: 600;
    margin-bottom: 8px;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 6px 14px;
    margin: 0;
    font-size: 13px;
  }
  dt {
    font-weight: 500;
    white-space: nowrap;
  }
  dd {
    margin: 0;
    white-space: nowrap;
    color: var(--muted);
  }
</style>
