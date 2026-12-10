// Undo / redo for the open project.
//
// Every content change (tabs, areas, selected colors, rows, adjustments, images)
// becomes a history step once it settles: continuous changes (dragging an area,
// moving a slider) become a single step, recorded when the mouse button is
// released and after a short pause. Switching tabs is not a step, but undoing returns
// to the tabs where the change was made. Opening another project clears the history.
import { untrack } from 'svelte';
import { app } from './state.svelte.js';

const SETTLE = 350;
const LIMIT = 100;

class History {
  undoStack = $state.raw([]);
  redoStack = $state.raw([]);

  #base = null; // last recorded state
  #latest = null; // current state (may be newer than #base)
  #timer = null;
  #pointer = false;

  #dirty = $state(false); // change not yet recorded
  canUndo = $derived(this.undoStack.length > 0 || this.#dirty);
  canRedo = $derived(this.redoStack.length > 0);

  init() {
    $effect.root(() => {
      $effect(() => {
        const s = app.historyState();
        untrack(() => this.#onChange(s));
      });
    });
    // nothing is recorded during a drag: the step comes on release
    window.addEventListener('pointerdown', () => (this.#pointer = true), true);
    const up = () => {
      this.#pointer = false;
      if (this.#latest && this.#base && this.#latest.key !== this.#base.key) this.#schedule();
    };
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
  }

  #onChange(s) {
    if (!this.#base || s.projectId !== this.#base.projectId) {
      // new or just-opened project: empty history
      clearTimeout(this.#timer);
      this.#base = this.#latest = s;
      this.#dirty = false;
      this.undoStack = [];
      this.redoStack = [];
      return;
    }
    this.#latest = s;
    this.#dirty = s.key !== this.#base.key;
    if (s.key === this.#base.key) {
      // only the view changed (active tab, selected row) or back to the recorded state
      clearTimeout(this.#timer);
      this.#base = s;
    } else {
      this.#schedule();
    }
  }

  #schedule() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      if (this.#pointer) return; // the button release will do it
      this.#commit();
    }, SETTLE);
  }

  #commit() {
    clearTimeout(this.#timer);
    if (!this.#latest || this.#latest.key === this.#base.key) return;
    this.undoStack = [...this.undoStack, this.#base].slice(-LIMIT);
    this.redoStack = [];
    this.#base = this.#latest;
    this.#dirty = false;
  }

  #apply(entry) {
    app.restoreHistory(entry);
    this.#base = this.#latest = untrack(() => app.historyState());
    this.#dirty = false;
  }

  undo() {
    this.#commit();
    if (!this.undoStack.length) return false;
    const prev = this.undoStack[this.undoStack.length - 1];
    this.undoStack = this.undoStack.slice(0, -1);
    this.redoStack = [...this.redoStack, this.#base];
    this.#apply(prev);
    return true;
  }

  redo() {
    this.#commit();
    if (!this.redoStack.length) return false;
    const next = this.redoStack[this.redoStack.length - 1];
    this.redoStack = this.redoStack.slice(0, -1);
    this.undoStack = [...this.undoStack, this.#base];
    this.#apply(next);
    return true;
  }
}

export const history = new History();
