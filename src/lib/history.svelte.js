// Annulla / ripeti per il progetto aperto.
//
// Ogni modifica del contenuto (schede, aree, colori selezionati, righe, regolazioni, immagini)
// diventa un passo della cronologia quando si assesta: i cambiamenti continui (trascinare
// un'area, muovere uno slider) diventano un solo passo, registrato a pulsante del mouse
// rilasciato e dopo una breve pausa. Cambiare scheda non è un passo, ma annullando si torna
// alle schede in cui era stata fatta la modifica. Aprire un altro progetto azzera la cronologia.
import { untrack } from 'svelte';
import { app } from './state.svelte.js';

const SETTLE = 350;
const LIMIT = 100;

class History {
  undoStack = $state.raw([]);
  redoStack = $state.raw([]);

  #base = null; // ultimo stato registrato
  #latest = null; // stato attuale (può essere più recente di #base)
  #timer = null;
  #pointer = false;

  #dirty = $state(false); // modifica non ancora registrata
  canUndo = $derived(this.undoStack.length > 0 || this.#dirty);
  canRedo = $derived(this.redoStack.length > 0);

  init() {
    $effect.root(() => {
      $effect(() => {
        const s = app.historyState();
        untrack(() => this.#onChange(s));
      });
    });
    // durante un trascinamento non si registra: il passo arriva al rilascio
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
      // progetto nuovo o appena aperto: cronologia vuota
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
      // cambiata solo la vista (scheda attiva, riga selezionata) o tornati allo stato registrato
      clearTimeout(this.#timer);
      this.#base = s;
    } else {
      this.#schedule();
    }
  }

  #schedule() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      if (this.#pointer) return; // lo farà il rilascio del pulsante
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
