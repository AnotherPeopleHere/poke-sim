import test from 'node:test';
import assert from 'node:assert/strict';
import { say, pileOf, winText, reasonText, choiceLine } from '../src/words.js';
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
  ['Tu: Budew usa Itchy Pollen', 'Il tuo Budew usa Itchy Pollen'],
  ['Tu: Meowth ex diventa il Pokémon attivo al posto di Budew', 'Il tuo Meowth ex diventa il Pokémon attivo al posto di Budew'],
  ['Tu mette in mano Crispin dal mazzo', 'Metti in mano Crispin dal mazzo'],
  ['Tu: nessun Pokémon Base, mulligan 1 · mostra Judge', 'Nessun Pokémon Base, mulligan 1 · mostri Judge'],
  ['Tu · moneta: testa, pesca 6 carte', 'Tu · moneta: testa, peschi 6 carte'],
  ['Nel prossimo turno Tu non può giocare carte Strumento dalla mano', 'Nel prossimo turno non puoi giocare carte Strumento dalla mano'],
  ['Prima Tu deve scegliere il nuovo Pokémon attivo', 'Prima devi scegliere il nuovo Pokémon attivo'],
  ['Prima Tu e Difficile deve scegliere il nuovo Pokémon attivo', 'Prima Tu e Difficile dovete scegliere il nuovo Pokémon attivo'],
  ['Prima Tu e Prof. Oak deve scegliere il nuovo Pokémon attivo', 'Prima Tu e Prof. Oak dovete scegliere il nuovo Pokémon attivo'],
  ['Difficile vince: ha preso tutti i premi e Tu non ha più Pokémon in gioco', 'Difficile vince: ha preso tutti i premi e non hai più Pokémon in gioco'],
  ['Tu vince: ha preso tutti i premi', 'Vinci: hai preso tutti i premi'],
  ['Tu si arrende', 'Ti arrendi'],
  // one card: the noun and its verb in the singular
  ['Tu pesca 1 carte', 'Peschi 1 carta'],
  ['1 carte in fondo al mazzo', '1 carta in fondo al mazzo'],
  ['Le altre 1 carte vanno in fondo al mazzo', 'L’altra carta va in fondo al mazzo'],
  ['Difficile scarta 1 Energie Lotta dal mazzo', 'Difficile scarta 1 Energia Lotta dal mazzo'],
  ['1 Energie tornano in mano a Tu', '1 Energia ti torna in mano'],
  ['Tu mette 1 premi in fondo al mazzo e prende 1 nuovi premi dalla cima', 'Metti 1 premio in fondo al mazzo e prendi 1 nuovo premio dalla cima'],
  ['Tu pesca 11 carte', 'Peschi 11 carte'],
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
test('le scelte senza testo dicono che cosa è stato scelto', () => {
  const deck = { kind: 'cards', zone: 'deck', options: ['a', 'b'] }, nm = x => ({ a: 'Budew', b: 'Munkidori' }[x] || x);
  assert.equal(say(choiceLine('Tu', deck, ['a', 'b'], nm)), 'Scegli: Budew, Munkidori');
  assert.equal(say(choiceLine('Tu', deck, [], nm)), 'Scegli: nessuna scelta');
  assert.equal(choiceLine('Rosso', deck, ['a'], nm, true), 'Rosso sceglie 1 carta', 'le carte che il bot prende dal mazzo restano nascoste');
  assert.equal(choiceLine('Rosso', { ...deck, zone: 'discard' }, ['a'], nm, true), 'Rosso sceglie: Budew');
  assert.equal(choiceLine('Rosso', { kind: 'spread', options: ['a', 'b'] }, ['a', 'b', 'a'], nm), 'Rosso sceglie: Budew ×2, Munkidori');
  assert.equal(choiceLine('Rosso', { kind: 'number', options: ['1', '3'] }, ['3'], nm), 'Rosso sceglie: 3');
  assert.equal(choiceLine('Rosso', { kind: 'option', options: ['si', 'no'], labels: ['Sì, rilancia', 'No'] }, ['si'], nm), 'Rosso sceglie: Sì, rilancia');
});
