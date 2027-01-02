# Il tavolo grafico

Un altro aspetto per la stessa partita: si sceglie in “Aspetto” (menù del simulatore) → Tavolo → Grafico. Di serie c'è il tavolo
classico, e finché non si cambia nulla di questa cartella viene caricato, tranne le scelte salvate.

Regole, bot, menù, scelte, registro e salvataggio restano in `ui/app.js`. Con il tavolo grafico il tavolo di sempre viene
disegnato trasparente, con i suoi pulsanti messi esattamente sopra le carte disegnate in 3D: un tocco, una mira o una scelta
passano quindi dallo stesso codice.

- `tavolo.js`: le carte (un elemento per carta, che si sposta), dove va ognuna (`posti`), la regia di ogni mossa (`mostra`)
  e i pulsanti sopra le carte (`sopra`, `specchia`). Il simulatore usa `disegna`, `fermo`, `vesti`, `misura`, `via`.
- `differenze.js`: che cosa è cambiato fra due stati (danni, KO, Premi, spostamenti). Puro, con i suoi test.
- `ventaglio.js`: le carte in mano su un arco di cerchio. Puro.
- `brani.js`: i brani, originali, scritti a sezioni (accordi, canti, disegni, ritmo), e come si leggono. Puro: qui si cambia la musica.
- `strumenti.js`: il campionatore in stile 16 bit (32 kHz, eco). Le registrazioni degli strumenti sono calcolate dal browser, senza file.
- `musica.js`: quale brano tocca (`umore`: cambia quando a qualcuno mancano 2 Premi o meno) e il passaggio da uno all'altro, a tempo.
  Si spegne da “Aspetto” o dal menù della partita.
- `mosse.js`: come si mette in scena un attacco. Il nome dice il gesto (morso, artigli, raggio, tuffo…) e l'elemento; senza indizi
  decide il tipo del Pokémon; il danno dice quanto è forte. Puro: una parola nuova si aggiunge qui.
- `colpi.js`: come si vedono i gesti e i colpi, diversi per ogni elemento. `marchio` e `firma` sono il segno del tipo: il simbolo e
  ciò che avvolge la carta di chi attacca (fiamme, liane, placche d'acciaio…) e poi, per un attimo, quella colpita.
- `effetti.js`: scintille, scoppi e spiriti su un canvas, e il pennello che usa `colpi.js`.
- `campo.js`: l'immagine del campo che si muove. Un piccolo programma WebGL la deforma: un colpo forte fa partire un'onda dal centro e
  ciò che incontra oscilla; acqua, lava, nuvole e pubblico si muovono da soli. Senza WebGL2 resta l'immagine ferma.
- `pezzi.js`: che cosa si muove in ogni campo e dove sta nell'immagine, come oscilla e che cosa cade (foglie, neve, spruzzi…). Puro.
- `aspetto.js`, `aspetto.css`: campi, ore, bustine, velocità e le scelte salvate (`pokesim.prototipo`).
- `campi/`: le immagini dei campi, con le anteprime in `campi/mini/`.

Il bot e i pannelli che si aprono da soli aspettano la fine dell'animazione (`fermo`). Un tocco sul tavolo la salta.
Se una mossa arriva prima della fine, quella in corso va subito al suo termine. Con “riduci movimento” attivo nel sistema non ci
sono animazioni. Se il tavolo grafico non si carica, si gioca su quello classico.
