import test from 'node:test';
import assert from 'node:assert/strict';
import { say, pileOf, winText, reasonText } from '../src/words.js';
const T = [
  ['Tu mette Budew in panchina', 'Metti Budew in panchina'],
  ['Tu ritira Budew (scarta Basic Darkness Energy): attivo Munkidori', 'Ritiri Budew (scarti Basic Darkness Energy): attivo Munkidori'],
  ['Moneta: testa, la vince Tu e sceglie chi inizia', 'Moneta: testa, la vinci tu e scegli chi inizia'],
  ['Tu sceglie: inizia Difficile', 'Scegli: inizia Difficile'],
  ['Tu sceglie: inizia Tu', 'Scegli: inizi tu'],
  ['Difficile sceglie: inizia Tu', 'Difficile sceglie: inizi tu'],
  ['Turno 3 · Tu pesca 1 carta', 'Turno 3 · peschi 1 carta'],
  ['Tu scarta Pokégear e pesca 3 carte', 'Scarti Pokégear e peschi 3 carte'],
  ['Tu pesca 4 carte, Difficile ne pesca 5', 'Peschi 4 carte, Difficile ne pesca 5'],
  ['Difficile pesca 4 carte, Tu ne pesca 5', 'Difficile pesca 4 carte, ne peschi 5'],
  ['Budew di Tu va KO: Difficile prende 1 premio', 'Il tuo Budew va KO: Difficile prende 1 premio'],
  ['Budew di Difficile va KO: Tu prende 1 premio', 'Budew di Difficile va KO: prendi 1 premio'],
  ['3 segnalini danno su Mega Lucario ex di Tu', '3 segnalini danno sul tuo Mega Lucario ex'],
  ['Budew di Tu non è più avvelenato', 'Il tuo Budew non è più avvelenato'],
  ['Budew nella panchina di Tu', 'Budew nella tua panchina'],
  ['Tu: Budew usa Itchy Pollen', 'Tu: Budew usa Itchy Pollen'],
  ['Tu: nessun Pokémon Base, mulligan 1 · mostra Judge', 'Nessun Pokémon Base, mulligan 1 · mostri Judge'],
  ['Tu · moneta: testa, pesca 6 carte', 'Tu · moneta: testa, peschi 6 carte'],
  ['Nel prossimo turno Tu non può giocare carte Strumento dalla mano', 'Nel prossimo turno non puoi giocare carte Strumento dalla mano'],
  ['Prima Tu deve scegliere il nuovo Pokémon attivo', 'Prima devi scegliere il nuovo Pokémon attivo'],
  ['Prima Tu e Difficile deve scegliere il nuovo Pokémon attivo', 'Prima Tu e Difficile dovete scegliere il nuovo Pokémon attivo'],
  ['Difficile vince: ha preso tutti i premi e Tu non ha più Pokémon in gioco', 'Difficile vince: ha preso tutti i premi e non hai più Pokémon in gioco'],
  ['Tu vince: ha preso tutti i premi', 'Vinci: hai preso tutti i premi'],
  ['Tu si arrende', 'Ti arrendi'],
  ['Ora è il turno di Tu', 'Ora è il tuo turno'],
  ['Tu: scarta 2 carte dalla mano (ne restano 3)', 'Scarta 2 carte dalla mano (ne restano 3)'],
  ['Stadio in gioco · di Tu', 'Stadio in gioco · tuo'],
  ['Rosso mette Budew in panchina', 'Rosso mette Budew in panchina'],
];
test('le frasi del giocatore “Tu” sono in seconda persona', () => { for (const [a, b] of T) assert.equal(say(a), b); });
test('titoli e risultato', () => {
  assert.equal(pileOf('Premi', 'Tu'), 'I tuoi premi'); assert.equal(pileOf('Premi', 'Rosso'), 'Premi di Rosso');
  assert.equal(winText('Tu'), 'Hai vinto'); assert.equal(reasonText('Tu', 'ha preso tutti i premi'), 'hai preso tutti i premi');
  assert.equal(reasonText('Rosso', 'Tu si arrende'), 'Ti arrendi');
});
