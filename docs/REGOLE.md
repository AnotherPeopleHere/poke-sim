# Regole del gioco nel motore

Fonte: *Pokémon Trading Card Game Rules*, regolamento ufficiale aggiornato a novembre 2026 (in questo file "p." = pagina).

Il *Play! Pokémon Tournament Rules Handbook* (settembre 2026) non contiene regole di gioco: parla di organizzazione,
penalità e formati dei tornei, e rimanda a un documento separato per le regole del TCG da torneo.

Tutte le regole qui sotto sono applicate dal motore (✅), ognuna con il test indicato.
Per i nomi dei test: `R` = `test/rules.test.js`, `E` = `test/engine.test.js`.

Gli effetti delle carte seguono le stesse regole: quelle con effetto automatico sono in `docs/CARTE.md`,
le altre si giocano con le azioni generiche del tavolo, scritte nel registro.

## Vittoria
| # | Regola | Stato |
|---|---|---|
| R1 | Vince chi prende tutti i propri premi (p. 8) | ✅ E “vittoria…” |
| R2 | Vince chi lascia l’avversario senza Pokémon in gioco (p. 8, 14) | ✅ E “vittoria…” |
| R3 | Perde chi non può pescare **all’inizio del proprio turno**; pescare per l’effetto di una carta con il mazzo vuoto non fa perdere (p. 10, 21) | ✅ E “vittoria…”, R “R3” |
| R4 | Se vincono tutti e due insieme: vince chi vince in più modi, altrimenti si gioca uno spareggio (p. 21) | ✅ R “R4” |

## Preparazione
| # | Regola | Stato |
|---|---|---|
| R5 | Si lancia una moneta: chi la vince **sceglie** chi inizia (p. 8) | ✅ R “R5” |
| R6 | Si mescola e si pescano 7 carte (p. 8) | ✅ E “preparazione…” |
| R7 | Prima un Pokémon Base come attivo, poi fino a 5 Pokémon Base in panchina (p. 8) | ✅ E “preparazione…” |
| R8 | Mulligan: senza Pokémon Base si mostra la mano, si rimescola e si ripescano 7 carte, finché ne esce uno; se nessuno dei due ne ha, entrambi mostrano e ricominciano (p. 8, 18) | ✅ R “R8” |
| R9 | L’avversario può pescare 1 carta per ogni mulligan **in più** fatto dall’altro (2 contro 5 → fino a 3); i Pokémon Base pescati vanno in panchina (p. 18) | ✅ R “R9” |
| R10 | Le prime 6 carte del mazzo diventano i premi (p. 8) | ✅ E “preparazione…” |

## Il turno
| # | Regola | Stato |
|---|---|---|
| R11 | Il turno inizia pescando 1 carta, anche il primo turno di chi inizia (p. 9–10) | ✅ E “preparazione…” |
| R12 | Panchina di al massimo 5 Pokémon (p. 7, 10) | ✅ R “R12” |
| R13 | Si evolve solo da un Pokémon con il nome esatto di “Evolves from”: i nomi con allenatore, forma regionale o simbolo sono nomi diversi (p. 11, 21, 25, 32) | ✅ E “evoluzione…” |
| R14 | Non si evolve nel proprio primo turno, né un Pokémon messo in gioco o già evoluto in questo turno (p. 11) | ✅ E “evoluzione…” |
| R15 | Evolvendo restano Energie, carte assegnate e danni; condizioni speciali ed effetti degli attacchi finiscono (p. 11) | ✅ R “R15” |
| R16 | Rare Candy: da Base direttamente alla Fase 2, con le stesse limitazioni di tempo (testo della carta) | ✅ E “evoluzione…” |
| R17 | Una sola Energia dalla mano per turno (p. 11) | ✅ E “una Energia…” |
| R18 | Strumenti e Oggetti Pokémon quanti se ne vuole; una sola carta Aiuto per turno; chi inizia non gioca Aiuto nel primo turno (p. 12) | ✅ E “una Energia…” |
| R19 | Stadio: resta in gioco, ce n’è uno solo, uno per turno, non con lo stesso nome di quello in gioco (p. 12) | ✅ E “Stadio…” |
| R20 | Stadi Leggendari: si giocano le due metà insieme e in gioco contano come una carta (p. 23) | ✅ R “R20” |
| R21 | Un solo Oggetto Pokémon per Pokémon (p. 44) | ✅ R “R21” |
| R22 | Ritirata: si scartano Energie pari al costo, una volta per turno, non da Addormentato o Paralizzato; condizioni ed effetti finiscono; dopo si può attaccare (p. 12) | ✅ E “ritirata…” |
| R23 | Abilità: quante se ne vuole, dall’attivo e dalla panchina; non sono attacchi (p. 12, 19) | ✅ `test/pokemon.test.js` |
| R24 | Chi inizia non attacca nel primo turno (p. 13) | ✅ E “una Energia…” |
| R25 | Attaccare chiude il turno: dopo l’attacco si fanno solo i suoi effetti, poi il turno finisce (p. 13) | ✅ R “R25” |

## Attacco e danni
| # | Regola | Stato |
|---|---|---|
| R26 | Il costo va pagato con le Energie assegnate; Incolore = qualsiasi tipo (p. 13) | ✅ E “costo…” |
| R27 | Debolezza e poi resistenza, solo sul Pokémon attivo e solo se il danno base non è 0 (p. 14, 20, 36) | ✅ E “debolezza…”, R “R27” |
| R28 | Mettere segnalini danno non è “fare danno”: niente debolezza né resistenza (p. 20) | ✅ R “R28” |
| R29 | KO con danni ≥ PS: il Pokémon e le carte assegnate negli scarti; l’avversario prende 1 premio (2 per gli ex, 3 per i Mega ex); si sceglie il nuovo attivo dalla panchina (p. 14, 24, 27) | ✅ E “attacco…”, R “R29” |
| R30 | Confuso: moneta prima di attaccare; con croce niente attacco e 3 segnalini sul confuso (p. 16, 20) | ✅ R “R30” |
| R31 | I Pokémon Tera ex in panchina non subiscono danni dagli attacchi (p. 28) | ✅ `test/pokemon.test.js` “Cruel Arrow…” |
| R32 | “Fino a X”: negli attacchi da 0 a X, negli altri effetti da 1 a X; “qualsiasi numero”: anche 0 (p. 21). Cercando nel mazzo (carte nascoste) si può sempre non trovare nulla | ✅ R “R32” |

## Controllo Pokémon (tra un turno e l’altro)
| # | Regola | Stato |
|---|---|---|
| R33 | Nell’ordine: Avvelenato, Bruciato, Addormentato, Paralizzato; poi si controllano i KO (p. 15) | ✅ R “R33” |
| R34 | Avvelenato: 1 segnalino; Bruciato: 2 segnalini poi moneta (testa guarisce); non si cumulano (p. 15–16) | ✅ E “ritirata…”, R “R33” |
| R35 | Addormentato: non attacca né si ritira, moneta (testa si sveglia) (p. 15) | ✅ R “R35” |
| R36 | Paralizzato: non attacca né si ritira, guarisce dopo il prossimo turno del suo giocatore (p. 16) | ✅ R “R36” |
| R37 | Addormentato, Confuso e Paralizzato si escludono (vale l’ultimo); Avvelenato e Bruciato si sommano (p. 16) | ✅ R “R37” |
| R38 | In panchina o evolvendosi un Pokémon guarisce da tutte le condizioni (p. 16) | ✅ R “R15”, E “ritirata…” |
| R39 | Gli effetti di carte “durante il controllo” si applicano qui, dopo le condizioni speciali (p. 15–16): veleni più forti (Crobat, Ariados, Team Rocket’s Nidoking ex, Mega Dragalge ex), Pecharunt, Perilous Jungle, Magmortar, Snorlax, Froslass, Team Rocket’s Tyranitar | ✅ R “R39” |

## Il mazzo
| # | Regola | Stato |
|---|---|---|
| R40 | 60 carte, al massimo 4 con lo stesso nome (Energie base escluse), almeno 1 Pokémon Base (p. 22) | ✅ E “le liste…” |
| R41 | Al massimo 1 carta ACE SPEC (p. 26) e 1 Pokémon Radiant (p. 29) | ✅ R “R41” |

La Lost Zone (p. 28) non c’è più nel formato Standard: il simulatore non la mostra.
