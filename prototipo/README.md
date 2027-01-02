# Prototipo grafico del tavolo

Una prova a parte: il tavolo del simulatore non la usa. Dal simulatore ci si arriva dal menù “Aspetto”. Si apre da `prototipo/`,
ad esempio con `python3 -m http.server` dalla cartella del repository e poi `http://localhost:8000/prototipo/`.

Mostra una sequenza sola, giocata dal motore vero: pesca, Energia, Phantom Dive, segnalini, KO, premi, promozione.

- `scena.js`: porta la partita al momento giusto e dice le mosse della sequenza.
- `differenze.js`: confronta due stati del motore e dice cosa è successo (danni, KO, premi, carte spostate).
- `tavolo.js`: le carte, i loro posti e la regia delle animazioni. Ogni carta è un elemento che resta nella pagina.
- `effetti.js`: scintille, anelli e spiriti su un canvas.
- `campi/`: le immagini dei campi (1344×756), tutte con la stessa inquadratura; `mini/` sono le anteprime del menù.
  Un campo nuovo è un'immagine, la sua anteprima e una riga in `CAMPI`.
- `aspetto.js`, `aspetto.css`: campi, momento del giorno e bustine, con la luce di alba e notte. Si scelgono nel menù del
  simulatore (`ui/aspetto.js`): Impostazioni, oppure “⋯” durante una partita.

Non legge e non scrive la partita salvata: campo e bustine scelti stanno in `pokesim.prototipo`. Non usa librerie. Con “riduci movimento” attivo nel sistema, niente animazioni.
