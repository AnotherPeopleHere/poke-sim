# poke-sim: note per chi ci lavora

- **Stile.** JavaScript puro con moduli ES, senza dipendenze e senza build. I test usano `node:test`
  (`npm test`). Ogni regola nuova o effetto di carta nuovo va con il suo test.
- **Lingua.** I messaggi per l'utente sono in italiano: i `RuleError` e le righe del registro.
  I nomi delle carte restano in inglese.
- **Il motore è puro.** `apply()` non modifica mai lo stato che riceve e tutta la casualità passa da `src/rng.js`
  con lo stato `rng` dentro la partita: non usare mai `Math.random`.
- **I dati delle carte.** `data/cards.json` è una copia di quello di Poke Report: aggiornalo copiando il file da
  lì, non modificarlo a mano.
- **I commit.** Un commit per funzione, con il messaggio in italiano.
- **Le cose da finire.** L'elenco è in `DA-FARE.md` del repository poke-report (vale per il sito e per il simulatore):
  quando un punto si chiude o ne nasce uno nuovo, aggiornalo nello stesso giro di lavoro.
