# Palette Maker

Generatore di palette di colori nel browser, fatto con Svelte 5 e Vite. Nessun backend: tutto gira lato client. Pensato per desktop.

**Live:** https://palette-maker-app.netlify.app

## Come funziona

1. *(Opzionale)* Carica un'immagine: trascinala sulla pagina, incollala con Ctrl+V o sceglila dal disco. In alternativa usa l'immagine di esempio.
2. Trascina sull'immagine per selezionare una o più aree (trascina un'area per spostarla, gli angoli per ridimensionarla, Canc per eliminarla).
   Zoom con lo slider in alto a destra sull'immagine o con Ctrl/⌘ + rotellina (pinch sul trackpad); quando è ingrandita ci si sposta con la rotellina, Spazio + trascina o il tasto centrale del mouse.
3. **Palette:** per ogni area compare una colonna di colori, ordinati a gradiente dal più chiaro al più scuro, più il colore medio dell'area. Lo slider "Colori per area" sceglie quanti colori estrarre.
4. **Composizione:** clicca i colori della palette per selezionarli (l'icona in alto a destra copia l'HEX). Formano la riga "Base" di una seconda griglia; ogni riga aggiunta applica a tutti i colori base le sue regolazioni di luminosità, contrasto, saturazione, tonalità, temperatura e tinta. Le colonne si riordinano trascinando le intestazioni; clic su un colore per copiarlo, "Copia" su una riga per copiarla intera.
5. **Layout:** Completo, Selezione (immagine + palette), Colori (palette + composizione, senza immagine), Composizione. Le sezioni si ridimensionano trascinando i divisori; doppio clic su un divisore per riportarlo alla dimensione di default. Layout e dimensioni restano salvati nel browser.
6. **Salvataggio:** i colori selezionati e le righe della composizione restano salvati nel browser (localStorage) e si ritrovano riaprendo la pagina. L'immagine e le aree invece non vengono salvate: per estrarre altri colori va ricaricata.
7. **Tema:** il pulsante in alto a destra passa da Auto (segue il sistema) a Chiaro a Scuro; la scelta resta salvata.

I colori si estraggono con k-means nello spazio colore OKLab; ogni colore è un pixel reale dell'immagine. Il colore medio e tutte le regolazioni sono calcolati in OKLab/OKLCH; i colori che escono dalla gamma sRGB vengono riportati dentro riducendo la saturazione, senza spostarne la tinta.

## Sviluppo

```
npm install
npm run dev     # server di sviluppo
npm run build   # build di produzione in dist/
```
