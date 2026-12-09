# Palette Maker

Generatore di palette di colori nel browser, fatto con Svelte 5 e Vite. Nessun backend: tutto gira lato client. Pensato per desktop.

**Live:** https://palette-maker-app.netlify.app

## Come funziona

1. *(Opzionale)* Carica un'immagine: trascinala sulla pagina, incollala con Ctrl+V o sceglila dal disco. In alternativa usa l'immagine di esempio.
2. Trascina sull'immagine per selezionare una o più aree (trascina un'area per spostarla, gli angoli per ridimensionarla, Canc per eliminarla).
   Il pulsante **i** nell'angolo in basso a sinistra dell'immagine elenca tutti i comandi. Zoom con lo slider in alto a destra sull'immagine o con Ctrl/⌘ + rotellina (pinch sul trackpad); quando è ingrandita ci si sposta con la rotellina, Spazio + trascina o il tasto centrale del mouse.
3. **Palette:** per ogni area compare una colonna di colori, ordinati a gradiente dal più chiaro al più scuro, più il colore medio dell'area. Lo slider "Colori per area" sceglie quanti colori estrarre. Il pulsante "Esporta" salva la palette attiva come CSS (variabili `--prefisso-area-n`, colori in HEX, RGB o OKLCH, colore medio facoltativo) o JSON (per ogni area posizione, colori in HEX/RGB/OKLCH con la quota occupata, colore medio): oppure PNG (la griglia com'è, a risoluzione doppia, con sfondo trasparente, chiaro o scuro e HEX facoltativi): anteprima, copia negli appunti o download.
4. **Composizione:** clicca i colori della palette per selezionarli (l'icona in alto a destra copia l'HEX), oppure seleziona un'intera colonna con il pulsante accanto alla miniatura dell'area o un'intera riga (anche quella dei colori medi) con i pulsanti a sinistra della griglia; un secondo clic toglie il gruppo, se è parzialmente selezionato aggiunge i colori mancanti. Formano la riga "Base" di una seconda griglia; ogni riga aggiunta applica a tutti i colori base le sue regolazioni di luminosità, contrasto, saturazione, tonalità, temperatura e tinta. Le colonne si riordinano trascinando le intestazioni; clic su un colore per copiarlo, "Copia" su una riga per copiarla intera. Il pulsante "Esporta" della composizione salva tutte le righe (Base e varianti) come CSS (`--prefisso-riga-n`, in HEX, RGB o OKLCH) o JSON (per ogni riga regolazioni e colori), oppure PNG con i nomi delle righe.
   **Preset:** il pulsante "Preset" nella composizione salva le righe di regolazione attuali (nomi e valori, senza colori) come preset riutilizzabile in qualsiasi progetto. Un preset si applica sostituendo le righe o aggiungendole in fondo; l'anteprima mostra le righe applicate ai colori selezionati. I preset restano salvati nel browser e si esportano/importano come file `.json` (formato `palette-maker-presets`), anche più insieme, con il selettore o trascinando i file sulla finestra o sulla pagina.
   **Schede:** ogni sezione ha la sua barra di schede, con nomi propri. *Immagini*: più immagini per progetto (quelle caricate, trascinate o incollate si aprono in nuove schede). *Palette*: ogni palette è un insieme di aree su un'immagine, con il suo numero di colori per area; un'immagine può avere più palette e scegliere una palette porta in vista la sua immagine. *Composizioni*: ognuna ha i suoi colori selezionati e le sue righe. Clic per passare a una scheda, Alt+1…9 per la scheda N della sezione sotto il puntatore, doppio clic per rinominare, clic centrale o × per chiudere, trascina per riordinare; palette e composizioni si duplicano con il pulsante accanto al +.
   **Annulla / ripeti:** Ctrl+Z (⌘+Z) e Ctrl+Shift+Z o Ctrl+Y (⌘+Shift+Z), oppure le frecce in alto. Vale per tutto il contenuto del progetto: aree, colori per area, schede (anche chiuse, immagine compresa), colori selezionati, righe e regolazioni, preset applicati. Un trascinamento o un movimento di slider è un solo passo; cambiare scheda non lo è, ma annullando si torna alla scheda della modifica. Nei campi di testo Ctrl+Z resta quello del browser. La cronologia (fino a 100 passi) vale per il progetto aperto e si azzera cambiando progetto o ricaricando la pagina.
5. **Layout:** Completo, Selezione (immagine + palette), Colori (palette + composizione, senza immagine), Composizione. Le sezioni si ridimensionano trascinando i divisori; doppio clic su un divisore per riportarlo alla dimensione di default. Layout e dimensioni restano salvati nel browser.
6. **Progetti:** ogni progetto (tutte le schede: immagini, palette con le loro aree, composizioni) si salva da solo nel browser, in IndexedDB (immagini comprese, come file binari). Il pulsante "Progetti" in alto a sinistra apre la barra laterale con la lista: si crea, apre, rinomina ed elimina; con le caselle si selezionano più progetti da esportare o eliminare insieme.
   **Esportazione/importazione:** un file `.json` con le immagini incorporate (formato `palette-maker`, versione 1), per uno o più progetti. Si importa con "Importa…" o trascinando i file sulla barra laterale (anche più file insieme); le immagini trascinate diventano nuovi progetti.
   Le immagini sono salvate compresse (WebP, massimo 1600px). Lo spazio disponibile dipende dal browser e dal disco (di solito centinaia di MB o più): la barra laterale mostra lo spazio usato e disponibile secondo la stima del browser, e avvisa se si esaurisce. In localStorage restano solo preferenze (layout, tema, ultimo progetto aperto). I progetti salvati in localStorage dalle versioni precedenti vengono spostati in automatico.
7. **Tema:** il pulsante in alto a destra passa da Auto (segue il sistema) a Chiaro a Scuro; la scelta resta salvata.

I colori si estraggono con k-means nello spazio colore OKLab; ogni colore è un pixel reale dell'immagine. Il colore medio e tutte le regolazioni sono calcolati in OKLab/OKLCH; i colori che escono dalla gamma sRGB vengono riportati dentro riducendo la saturazione, senza spostarne la tinta.

## Sviluppo

```
npm install
npm run dev     # server di sviluppo
npm run build   # build di produzione in dist/
```
