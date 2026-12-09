<script>
  // Due pannelli separati da un divisore trascinabile.
  // dir 'row' = affiancati (divisore verticale), 'col' = uno sopra l'altro.
  // Doppio clic sul divisore: torna alla proporzione di default.
  let { dir = 'row', ratio = $bindable(0.5), min = 0.15, onreset, first, second } = $props();

  let el;
  let dragging = $state(false);

  function down(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    dragging = true;
    const move = (ev) => {
      const p = dir === 'row' ? (ev.clientX - r.left) / r.width : (ev.clientY - r.top) / r.height;
      ratio = Math.min(1 - min, Math.max(min, p));
    };
    const up = () => {
      dragging = false;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
</script>

<div class="split {dir}" class:dragging bind:this={el}>
  <div class="pane" style:flex-basis="calc({ratio * 100}% - 3px)">{@render first()}</div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="gutter" onpointerdown={down} ondblclick={onreset} title="Trascina per ridimensionare · doppio clic per ripristinare"></div>
  <div class="pane rest">{@render second()}</div>
</div>

<style>
  .split {
    display: flex;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
  }
  .split.col {
    flex-direction: column;
  }
  .pane {
    position: relative;
    flex-grow: 0;
    flex-shrink: 0;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    display: flex;
  }
  .pane.rest {
    flex: 1 1 0;
  }
  .gutter {
    flex: 0 0 6px;
    position: relative;
    background: var(--line);
    z-index: 2;
  }
  .row > .gutter {
    cursor: col-resize;
  }
  .col > .gutter {
    cursor: row-resize;
  }
  .gutter::after {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--accent);
    opacity: 0;
    transition: opacity 0.12s;
  }
  .gutter:hover::after,
  .dragging > .gutter::after {
    opacity: 0.7;
  }
  .dragging {
    user-select: none;
  }
  .dragging.row {
    cursor: col-resize;
  }
  .dragging.col {
    cursor: row-resize;
  }
  .dragging > .pane {
    pointer-events: none;
  }
</style>
