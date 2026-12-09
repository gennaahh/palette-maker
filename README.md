# Palette Maker

Generatore di palette di colori nel browser, fatto con Svelte 5 e Vite. Nessun backend: tutto gira lato client. Pensato per desktop.

**Live:** https://palette-maker-app.netlify.app

## Come funziona

1. *(Opzionale)* Carica un'immagine: trascinala sulla pagina, incollala con Ctrl+V o sceglila dal disco. In alternativa usa l'immagine di esempio.
2. Trascina sull'immagine per selezionare una o più aree (trascina un'area per spostarla, gli angoli per ridimensionarla, Canc per eliminarla).
3. Per ogni area compare una colonna di colori, ordinati a gradiente dal più chiaro al più scuro. Lo slider "Colori per area" sceglie quanti colori estrarre. Clic su un colore per copiarne il codice HEX.

I colori si estraggono con k-means nello spazio colore OKLab; ogni colore è un pixel reale dell'immagine. L'ordine a gradiente mette ogni colore accanto a quello più simile.

## Sviluppo

```
npm install
npm run dev     # server di sviluppo
npm run build   # build di produzione in dist/
```
