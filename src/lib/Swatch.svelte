<script>
  // Una cella colore. Clic: onpick (se presente) oppure copia. Icona in alto a destra: copia HEX.
  let { color, picked = false, showHex = true, label = '', title = '', onpick = null, oncopy } = $props();

  const light = $derived(color.L > 0.68);

  function activate() {
    if (onpick) onpick();
    else oncopy(color.hex);
  }
</script>

<div
  class="sw"
  class:light
  class:picked
  class:pickable={!!onpick}
  style:background={color.hex}
  {title}
  role="button"
  tabindex="0"
  onclick={activate}
  onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), activate())}
>
  {#if picked}<span class="check" aria-label="selezionato">✓</span>{/if}
  {#if onpick}
    <button
      class="copy"
      title="Copia {color.hex.toUpperCase()}"
      aria-label="Copia {color.hex.toUpperCase()}"
      onclick={(e) => (e.stopPropagation(), oncopy(color.hex))}
    >
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"
        ><rect x="5" y="5" width="9" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.6" /><path
          d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
        /></svg
      >
    </button>
  {/if}
  {#if label}<small>{label}</small>{/if}
  {#if showHex}<span class="hex">{color.hex.toUpperCase()}</span>{/if}
</div>

<style>
  .sw {
    position: relative;
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: flex-start;
    gap: 4px;
    padding: 0 8px 5px;
    font: 500 11px/1 var(--mono);
    color: rgb(255 255 255 / 0.85);
    cursor: copy;
    outline: none;
  }
  .sw.pickable {
    cursor: pointer;
  }
  .sw.light {
    color: rgb(0 0 0 / 0.7);
  }
  .sw:hover,
  .sw:focus-visible {
    z-index: 1;
    box-shadow: inset 0 0 0 2px rgb(255 255 255 / 0.85), inset 0 0 0 3px rgb(0 0 0 / 0.35);
  }
  .sw.picked {
    z-index: 1;
    box-shadow: inset 0 0 0 3px #fff, inset 0 0 0 4px rgb(0 0 0 / 0.5);
  }
  .check {
    position: absolute;
    top: 5px;
    left: 6px;
    width: 16px;
    height: 16px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: #fff;
    color: #111;
    font: 700 10px/1 var(--font);
  }
  .copy {
    all: unset;
    position: absolute;
    top: 4px;
    right: 4px;
    width: 20px;
    height: 20px;
    display: grid;
    place-items: center;
    border-radius: 4px;
    cursor: copy;
    color: inherit;
    background: rgb(0 0 0 / 0.25);
    opacity: 0;
  }
  .sw.light .copy {
    background: rgb(255 255 255 / 0.45);
  }
  .sw:hover .copy,
  .copy:focus-visible {
    opacity: 1;
  }
  .copy:hover {
    background: rgb(0 0 0 / 0.45);
  }
  .sw.light .copy:hover {
    background: rgb(255 255 255 / 0.75);
  }
  small {
    font: 600 10px/1 var(--font);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    opacity: 0.8;
  }
</style>
