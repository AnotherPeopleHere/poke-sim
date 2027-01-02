# Prototipo grafico del tavolo

Una prova a parte: il simulatore (`index.html`, `ui/`, `src/`) non cambia e non la usa. Si apre da `prototipo/`,
ad esempio con `python3 -m http.server` dalla cartella del repository e poi `http://localhost:8000/prototipo/`.

Mostra una sequenza sola, giocata dal motore vero: pesca, Energia, Phantom Dive, segnalini, KO, premi, promozione.

- `scena.js`: porta la partita al momento giusto e dice le mosse della sequenza.
- `differenze.js`: confronta due stati del motore e dice cosa è successo (danni, KO, premi, carte spostate).
- `tavolo.js`: le carte, i loro posti e la regia delle animazioni. Ogni carta è un elemento che resta nella pagina.
- `effetti.js`: scintille, anelli e spiriti su un canvas.
- `stadio.js`: lo stadio intorno al tavolo (campo, tabelloni, tribune), con la stessa prospettiva delle carte.
  Un tema nuovo è una riga in `STADI`.
- `bustine.js`: colori e motivi delle bustine. Un motivo nuovo è una riga in `MOTIVI` e una in `style.css`.

Non legge e non scrive la partita salvata: stadio e bustine scelti stanno in `pokesim.prototipo`. Non usa librerie. Con “riduci movimento” attivo nel sistema, niente animazioni.
