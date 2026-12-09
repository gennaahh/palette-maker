// Tema dell'interfaccia: 'auto' segue il sistema operativo, oppure 'light' / 'dark'.
// Su <html> data-theme contiene sempre il tema effettivo ('light' o 'dark').
const KEY = 'palette-maker:theme';
const MODES = ['auto', 'light', 'dark'];
const media = window.matchMedia('(prefers-color-scheme: light)');

function stored() {
  try {
    const v = localStorage.getItem(KEY);
    return MODES.includes(v) ? v : 'auto';
  } catch {
    return 'auto';
  }
}

class Theme {
  mode = $state(stored());
  systemLight = $state(media.matches);
  resolved = $derived(this.mode === 'auto' ? (this.systemLight ? 'light' : 'dark') : this.mode);

  constructor() {
    media.addEventListener('change', (e) => (this.systemLight = e.matches));
    $effect.root(() => {
      $effect(() => {
        document.documentElement.dataset.theme = this.resolved;
        try {
          localStorage.setItem(KEY, this.mode);
        } catch {
          /* storage non disponibile */
        }
      });
    });
  }

  cycle() {
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
  }
}

export const theme = new Theme();
