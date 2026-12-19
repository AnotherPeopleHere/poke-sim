# poke-sim

Il simulatore del Gioco di Carte Collezionabili Pokémon per [Poke Report](https://github.com/AnotherPeopleHere/poke-report):
si giocano entrambi i lati di un matchup per studiare sequenze e combo, con un registro che permette di
tornare indietro e avanti mossa per mossa, riprovare una linea diversa da un punto qualsiasi e annotare le mosse.

## Com'è fatto

- **`src/engine.js`, il motore delle regole.** `apply(stato, azione, db)` restituisce un nuovo stato oppure un
  `RuleError` con un messaggio in italiano. Ogni cosa che succede in una partita è un'azione.
- **`src/game.js`, la partita con la sua storia.** Le azioni formano un albero:
  - indietro e avanti spostano solo un cursore;
  - una mossa nuova fatta da un punto passato apre un ramo ("riprova da qui");
  - ogni mossa può avere una nota;
  - la partita si salva in JSON e si riapre identica.
- **`src/rng.js`, la casualità con un seme.** I mescolamenti e le monete dipendono da un seme salvato nella partita:
  rigiocando le stesse azioni si ottiene esattamente la stessa partita.
- **`src/cards.js`, le carte.** Le prende dal file `data/cards.json` che Poke Report genera ogni giorno, con tutte
  le carte del formato Standard. Qui ce n'è una copia per i test.
- **`src/deck.js`, le liste.** Le legge nel formato di Pokémon TCG Live (`4 N's Zorua JTG 97`) e controlla le
  regole del mazzo.
- **`src/effects.js` e `src/pokemon.js`, gli effetti delle carte.** Allenatori, Abilità, attacchi, Oggetti Pokémon,
  Stadi ed Energie speciali, scritti come passi: le scelte da chiedere al giocatore e quello che succede dopo.
- **`src/bot.js`, il bot.** Gioca un lato da solo, con piani per gli archetipi più giocati (`src/plans`).
- **`ui/`, il tavolo.** L'interfaccia del simulatore nel browser, con il bot in un worker.

## Le regole che il motore applica già

- **Preparazione:** 7 carte, mulligan automatici con carte extra per l'avversario, 6 premi, moneta per chi inizia.
- **Limiti per turno:**
  - la pescata a inizio turno;
  - 1 Energia dalla mano e 1 Aiuto per turno;
  - chi inizia non gioca Aiuto e non attacca nel primo turno.
- **Evoluzioni:** non nel tuo primo turno, né su un Pokémon messo in gioco o evoluto nello stesso turno.
  Rare Candy porta un Pokémon Base direttamente alla Fase 2. Evolvendo finiscono condizioni ed effetti degli attacchi.
- **Stadi e Oggetti:** 1 Stadio per turno e non con lo stesso nome; 1 Oggetto Pokémon per Pokémon.
- **Ritirata:** costo in Energie, una volta per turno, non se addormentato o paralizzato.
- **Attacchi:** costo, debolezza, resistenza e confusione; i Pokémon Tera ex in panchina non prendono danni.
- **Condizioni speciali:** gestite anche nel controllo tra un turno e l'altro (veleno, bruciatura, sonno,
  paralisi), insieme agli effetti delle carte che agiscono in quel momento.
- **KO e premi:** i KO assegnano i premi giusti (1, 2 per gli ex, 3 per i Mega ex), poi va promosso il nuovo
  Pokémon attivo.
- **Vittoria:** presi tutti i premi, avversario senza Pokémon in gioco, oppure avversario che non può pescare.

L'elenco completo, regola per regola con il suo test, è in [`docs/REGOLE.md`](docs/REGOLE.md).

## Effetti delle carte

Le carte delle liste del meta fanno da sole il loro effetto: chiedono le scelte che servono e fanno il resto,
con le loro condizioni e i loro limiti. L'elenco è in [`docs/CARTE.md`](docs/CARTE.md); le carte nuove si
aggiungono man mano che entrano nelle liste.

Le altre carte si giocano con azioni generiche, tutte scritte nel registro:

| Azione | Cosa fa |
|---|---|
| `move` | sposta una carta tra le zone |
| `toBench` | mette un Pokémon in panchina |
| `drawCards` | pesca carte |
| `shuffle` | rimescola il mazzo |
| `damage` | mette o toglie segnalini danno |
| `switch` | scambia il Pokémon attivo |
| `condition` | assegna una condizione speciale |
| `coin` | lancia una moneta |

## Test

```bash
npm test
```

I test controllano ogni regola e ogni effetto automatico con carte vere; le liste in `test/decks/` sono quelle dei
primi due della LAIC.
