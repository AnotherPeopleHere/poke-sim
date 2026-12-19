// Cards of the meta lists that were not automatic yet (DA-FARE point 18): one test (at least) per card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, deckOf, find, A, fails, give, play, withText } from './helpers.js';

const nameOf = (s, i) => db.get(s.instances[i]).name;
const choose = (s, picks) => A(s, { type: 'choose', picks }).state;
const end = s => A(s, { type: 'endTurn' }).state;
// a game at Blu's turn 3 with the given Active/Bench (Blu = 0, Rosso = 1)
function at(d0, d1, active, bench = [[], []]) { return end(end(play(deckOf(d0), deckOf(d1), { active, bench }))); }
// attach basic Energy (from the deck) to a Pokémon, without the once-per-turn rule
function energize(s, ref, name, n = 1) { const [p, z, i] = ref.split(':'), P = s.players[+p], sl = z === 'active' ? P.active : P.bench[+i];
  for (let k = 0; k < n; k++) { const zone = ['deck', 'hand', 'prizes'].find(z => find(s, +p, z, name)); if (!zone) throw new Error('niente ' + name); const e = find(s, +p, zone, name); P[zone].splice(P[zone].indexOf(e), 1); sl.energy.push(e); } return s; }
const atk = (s, name) => A(s, { type: 'attack', name }).state;
const dmgOn = (s, p) => s.players[p].active ? s.players[p].active.damage : null;

test('Enamorus, Love Resonance: 80, o 200 se un tuo Pokémon ha lo stesso tipo di uno dell’avversario', () => {
  const ena = withText('Enamorus', 'Love Resonance');
  let s = at([[ena, 2]], [['Mega Kangaskhan ex', 2], ['Latias ex', 1]], ['Enamorus', 'Mega Kangaskhan ex']);
  s = energize(s, '0:active', 'Psychic Energy', 3);
  assert.equal(dmgOn(atk(s, 'Love Resonance'), 1), 80);
  s = at([[ena, 2]], [['Mega Kangaskhan ex', 2], ['Latias ex', 1]], ['Enamorus', 'Mega Kangaskhan ex'], [[], ['Latias ex']]);
  s = energize(s, '0:active', 'Psychic Energy', 3);
  assert.equal(dmgOn(atk(s, 'Love Resonance'), 1), 200);
});

test('Enamorus, Rising Heart: +100 contro un Pokémon ex attivo', () => {
  const ena = withText('Enamorus', 'Rising Heart');
  let s = at([[ena, 2]], [['Budew', 4]], ['Enamorus', 'Budew']);
  s = energize(s, '0:active', 'Psychic Energy', 4);
  assert.equal(atk(s, 'Rising Heart').players[0].prizes.length, 5, 'Budew va KO');
  s = at([[ena, 2]], [['Mega Kangaskhan ex', 2]], ['Enamorus', 'Mega Kangaskhan ex']);
  s = energize(s, '0:active', 'Psychic Energy', 4);
  assert.equal(dmgOn(atk(s, 'Rising Heart'), 1), 200);
});

test('Regigigas, Jewel Breaker: 100, o 330 contro un Pokémon Tera attivo', () => {
  let s = at([['Regigigas', 2]], [['Fezandipiti ex', 2]], ['Regigigas', 'Fezandipiti ex']);
  s = energize(s, '0:active', 'Psychic Energy', 4);
  assert.equal(dmgOn(atk(s, 'Jewel Breaker'), 1), 100);
  s = at([['Regigigas', 2]], [['Teal Mask Ogerpon ex', 2], ['Budew', 2]], ['Regigigas', 'Teal Mask Ogerpon ex'], [[], ['Budew']]);
  s = energize(s, '0:active', 'Psychic Energy', 4);
  s = atk(s, 'Jewel Breaker');
  assert.equal(s.players[0].prizes.length, 4, 'Ogerpon ex va KO: 2 premi');
});

test('Gouging Fire ex, Blaze Blitz: non di nuovo finché non lascia il posto di attivo', () => {
  let s = at([['Gouging Fire ex', 2], ['Budew', 2], ['Switch', 4], ['Fire Energy', 8]], [['Mega Kangaskhan ex', 4]], ['Gouging Fire ex', 'Mega Kangaskhan ex'], [['Budew'], []]);
  s = energize(s, '0:active', 'Fire Energy', 3);
  s = atk(s, 'Blaze Blitz'); assert.equal(dmgOn(s, 1), 260);
  s = end(s); s = end(s);
  fails(s, { type: 'attack', name: 'Blaze Blitz' }, /di nuovo/);
  // in panchina e di nuovo attivo: può riusarlo
  for (let k = 0; k < 2; k++) { const sw = give(s, 0, 'Switch'); s = A(s, { type: 'playTrainer', card: sw }).state; s = choose(s, ['0:bench:0']); }
  assert.equal(nameOf(s, s.players[0].active.cards.at(-1)), 'Gouging Fire ex');
  s = atk(s, 'Blaze Blitz'); assert.ok(s.players[1].active === null || s.players[1].active.damage >= 260 || s.players[0].prizes.length < 6);
});

test('Handheld Fan: se l’attivo con il Fan è danneggiato, un’Energia dell’attaccante passa alla sua panchina', () => {
  let s = at([['Regigigas', 2], ['Budew', 2]], [['Mega Kangaskhan ex', 2], ['Handheld Fan', 1]], ['Regigigas', 'Mega Kangaskhan ex'], [['Budew'], []]);
  s = energize(s, '0:active', 'Psychic Energy', 4);
  const fan = find(s, 1, 'deck', 'Handheld Fan'); s.players[1].deck.splice(s.players[1].deck.indexOf(fan), 1); s.players[1].active.tools.push(fan);
  s = atk(s, 'Jewel Breaker');
  assert.equal(s.players[0].active.energy.length, 3);
  assert.equal(s.players[0].bench[0].energy.length, 1);
});

test('Scoop Up Cyclone: un tuo Pokémon e le carte assegnate tornano in mano; l’attivo solo con qualcuno in panchina', () => {
  let s = at([['Budew', 2], ['Regigigas', 1], ['Scoop Up Cyclone', 1]], [['Budew', 4]], ['Regigigas', 'Budew']);
  s = energize(s, '0:active', 'Psychic Energy', 2);
  let c = give(s, 0, 'Scoop Up Cyclone');
  fails(s, { type: 'playTrainer', card: c });
  s = at([['Budew', 2], ['Regigigas', 1], ['Scoop Up Cyclone', 1]], [['Budew', 4]], ['Regigigas', 'Budew'], [['Budew'], []]);
  s = energize(s, '0:active', 'Psychic Energy', 2);
  c = give(s, 0, 'Scoop Up Cyclone'); const n = s.players[0].hand.length;
  s = A(s, { type: 'playTrainer', card: c }).state; s = choose(s, ['0:active']);
  assert.equal(s.players[0].active, null);
  assert.equal(s.pending.type, 'promote');
  assert.equal(s.players[0].hand.length, n - 1 + 3, 'Regigigas e 2 Energie in mano');
  s = A(s, { type: 'promote', player: 0, bench: 0 }).state;
  assert.equal(nameOf(s, s.players[0].active.cards.at(-1)), 'Budew');
});

// put an evolution (from the deck) on top of a Pokémon in play, for the test
function onTop(s, ref, name) { const [p, z, i] = ref.split(':'), P = s.players[+p], sl = z === 'active' ? P.active : P.bench[+i];
  for (const zone of ['deck', 'hand', 'prizes']) { const x = P[zone].find(i => nameOf(s, i) === name); if (x) { P[zone].splice(P[zone].indexOf(x), 1); sl.cards.push(x); return s; } }
  throw new Error('non trovo ' + name); }
const res = (s, a) => A(s, a);

test('Paldean Tauros, Spirited Tackle: +90 contro un Pokémon Fase 1 attivo', () => {
  let s = at([['Paldean Tauros', 2], ['Fire Energy', 6]], [['Dreepy', 2], ['Drakloak', 2]], ['Paldean Tauros', 'Dreepy']);
  let k = at([['Paldean Tauros', 2], ['Fire Energy', 6]], [['Mega Kangaskhan ex', 2]], ['Paldean Tauros', 'Mega Kangaskhan ex']);
  assert.equal(dmgOn(atk(energize(k, '0:active', 'Fire Energy', 3), 'Spirited Tackle'), 1), 90, 'contro un Base: 90');
  s = energize(s, '0:active', 'Fire Energy', 3); s = onTop(s, '1:active', 'Drakloak'); s = atk(s, 'Spirited Tackle');
  assert.equal(s.players[0].prizes.length, 5, 'Drakloak (90 PS) va KO con 180');
});

test('Entei, Flare Fall: +90 con almeno 4 Energie Fuoco in gioco', () => {
  let s = at([['Entei', 2], ['Fire Energy', 8]], [['Mega Kangaskhan ex', 2]], ['Entei', 'Mega Kangaskhan ex'], [['Entei'], []]);
  s = energize(s, '0:active', 'Fire Energy', 2);
  assert.equal(dmgOn(atk(s, 'Flare Fall'), 1), 30);
  s = energize(s, '0:bench:0', 'Fire Energy', 2);
  assert.equal(dmgOn(atk(s, 'Flare Fall'), 1), 120);
});

test('Cacturne: Punishing Needles conta le Abilità dell’avversario, Linear Attack colpisce chi vuoi', () => {
  let s = at([['Cacnea', 2], ['Cacturne', 2], ['Grass Energy', 6]], [['Fezandipiti ex', 2], ['Budew', 2]], ['Cacnea', 'Fezandipiti ex'], [[], ['Budew']]);
  s = onTop(s, '0:active', 'Cacturne'); s = energize(s, '0:active', 'Grass Energy', 1);
  assert.equal(dmgOn(atk(s, 'Punishing Needles'), 1), 60, 'Fezandipiti ex ha un’Abilità: 10 + 50');
  s = A(s, { type: 'attack', name: 'Linear Attack' }).state; s = choose(s, ['1:bench:0']);
  assert.equal(s.players[1].bench.length, 0, 'Budew in panchina va KO con 30');
});

test('Cacnea, Knock Away: 10 o 20 con la moneta', () => {
  let s = at([['Cacnea', 2]], [['Mega Kangaskhan ex', 2]], ['Cacnea', 'Mega Kangaskhan ex']);
  s = energize(s, '0:active', 'Psychic Energy', 1);
  assert.ok([10, 20].includes(dmgOn(atk(s, 'Knock Away'), 1)));
});

test('Doublade, Weaponized Swords: 60 per ogni Honedge, Doublade e Aegislash mostrato dalla mano', () => {
  let s = at([['Honedge', 3], ['Doublade', 3], ['Aegislash', 1]], [['Mega Kangaskhan ex', 2]], ['Honedge', 'Mega Kangaskhan ex']);
  s = onTop(s, '0:active', 'Doublade'); s = energize(s, '0:active', 'Psychic Energy', 2);
  s.players[0].hand = []; give(s, 0, 'Honedge'); give(s, 0, 'Aegislash');
  assert.equal(dmgOn(atk(s, 'Weaponized Swords'), 1), 120);
});

test('Aegislash, Metal Slash: nel tuo prossimo turno non attacca', () => {
  let s = at([['Honedge', 2], ['Doublade', 1], ['Aegislash', 1], ['Metal Energy', 8]], [['Mega Kangaskhan ex', 4]], ['Honedge', 'Mega Kangaskhan ex']);
  s = onTop(s, '0:active', 'Doublade'); s = onTop(s, '0:active', 'Aegislash'); s = energize(s, '0:active', 'Metal Energy', 4);
  s = atk(s, 'Metal Slash'); s = end(end(s));
  fails(s, { type: 'attack', name: 'Slash' }, /non può attaccare/);
});

test('Hop’s Zacian ex: Insta-Strike colpisce anche la panchina, Brave Slash non due turni di fila', () => {
  let s = at([["Hop's Zacian ex", 2], ['Metal Energy', 8]], [['Mega Kangaskhan ex', 2], ['Budew', 2]], ["Hop's Zacian ex", 'Mega Kangaskhan ex'], [[], ['Budew']]);
  s = energize(s, '0:active', 'Metal Energy', 4);
  s = A(s, { type: 'attack', name: 'Insta-Strike' }).state; s = choose(s, ['1:bench:0']);
  assert.equal(dmgOn(s, 1), 30); assert.equal(s.players[1].bench.length, 0);
  s = end(end(s)); s = atk(s, 'Brave Slash'); s = end(end(s));
  fails(s, { type: 'attack', name: 'Brave Slash' }, /in questo turno/);
});

test('Farigiraf ex: Armor Tail ferma i Pokémon Base ex, Dirty Beam colpisce anche la panchina', () => {
  let s = at([["Hop's Zacian ex", 2], ['Metal Energy', 6]], [['Girafarig', 2], ['Farigiraf ex', 2]], ["Hop's Zacian ex", 'Girafarig']);
  s = onTop(s, '1:active', 'Farigiraf ex'); s = energize(s, '0:active', 'Metal Energy', 1);
  s = atk(s, 'Insta-Strike'); assert.equal(dmgOn(s, 1), 0);
  s = at([['Girafarig', 2], ['Farigiraf ex', 2]], [['Mega Kangaskhan ex', 2], ['Budew', 2]], ['Girafarig', 'Mega Kangaskhan ex'], [[], ['Budew']]);
  s = onTop(s, '0:active', 'Farigiraf ex'); s = energize(s, '0:active', 'Psychic Energy', 3);
  s = A(s, { type: 'attack', name: 'Dirty Beam' }).state; s = choose(s, ['1:bench:0']);
  assert.equal(dmgOn(s, 1), 160); assert.equal(s.players[1].bench.length, 0);
});

test('Girafarig, Dual Headbutt: 10 danni anche a un tuo Pokémon in panchina', () => {
  let s = at([['Girafarig|TWM 83', 2], ['Budew', 2]], [['Mega Kangaskhan ex', 2]], ['Girafarig', 'Mega Kangaskhan ex'], [['Budew'], []]);
  s = energize(s, '0:active', 'Psychic Energy', 1);
  s = A(s, { type: 'attack', name: 'Dual Headbutt' }).state; s = choose(s, ['0:bench:0']);
  assert.equal(dmgOn(s, 1), 30); assert.equal(s.players[0].bench[0].damage, 10);
});

test('Mega Golurk ex: attacca solo con 10 carte in mano, Goliath’s Punch fa 30 a sé', () => {
  let s = at([['Golett', 2], ['Mega Golurk ex', 2]], [['Mega Kangaskhan ex', 2]], ['Golett', 'Mega Kangaskhan ex']);
  s = onTop(s, '0:active', 'Mega Golurk ex'); s = energize(s, '0:active', 'Psychic Energy', 2);
  s.players[0].hand = s.players[0].hand.slice(0, 5);
  fails(s, { type: 'attack', name: "Goliath's Punch" }, /10 carte/);
  while (s.players[0].hand.length < 10) s.players[0].hand.push(s.players[0].deck.pop());
  s = atk(s, "Goliath's Punch");
  assert.equal(s.players[0].active.damage, 30); assert.equal(s.players[0].prizes.length, 3, 'Mega Kangaskhan ex KO: 3 premi');
});

test('Haunter, Haunt: 3 segnalini danno sull’attivo dell’avversario', () => {
  let s = at([['Gastly', 2], ['Haunter|POR 49', 2], ['Darkness Energy', 6]], [['Mega Kangaskhan ex', 2]], ['Gastly', 'Mega Kangaskhan ex']);
  s = onTop(s, '0:active', 'Haunter'); s = energize(s, '0:active', 'Darkness Energy', 1);
  assert.equal(dmgOn(atk(s, 'Haunt'), 1), 30);
});

test('Team Rocket’s Wobbuffet, Rocket Mirror: i segnalini di un Pokémon del Team Rocket in panchina passano all’attivo avversario', () => {
  let s = at([["Team Rocket's Wobbuffet", 3]], [['Mega Kangaskhan ex', 2]], ["Team Rocket's Wobbuffet", 'Mega Kangaskhan ex'], [["Team Rocket's Wobbuffet"], []]);
  s = energize(s, '0:active', 'Psychic Energy', 2); s.players[0].bench[0].damage = 50;
  s = A(s, { type: 'attack', name: 'Rocket Mirror' }).state; s = choose(s, ['0:bench:0']);
  assert.equal(s.players[0].bench[0].damage, 0); assert.equal(dmgOn(s, 1), 50);
});

test('Flutter Mane: da attivo toglie le Abilità all’attivo avversario; Hex Hurl mette 2 segnalini in panchina', async () => {
  const { abilitiesOn } = await import('../src/engine.js');
  let s = at([['Flutter Mane', 2]], [['Fezandipiti ex', 2], ['Budew', 2]], ['Flutter Mane', 'Fezandipiti ex'], [[], ['Budew']]);
  assert.equal(abilitiesOn(s, db, s.players[1].active), false);
  assert.equal(abilitiesOn(s, db, s.players[0].active), true);
  s = energize(s, '0:active', 'Psychic Energy', 3);
  s = A(s, { type: 'attack', name: 'Hex Hurl' }).state; s = choose(s, ['1:bench:0', '1:bench:0']);
  assert.equal(dmgOn(s, 1), 90); assert.equal(s.players[1].bench[0].damage, 20);
});

test('Stunfisk, Pouncing Trap: l’attivo avversario non si ritira e nel tuo prossimo turno prende 100 in più', () => {
  let s = at([['Stunfisk', 2], ['Lightning Energy', 6]], [['Mega Kangaskhan ex', 2], ['Budew', 2]], ['Stunfisk', 'Mega Kangaskhan ex'], [[], ['Budew']]);
  s = energize(s, '0:active', 'Lightning Energy', 1);
  s = atk(s, 'Pouncing Trap'); assert.equal(dmgOn(s, 1), 30); s = end(s);
  fails(s, { type: 'retreat', bench: 0 }, /non può ritirarsi/);
  s = end(s); s = atk(s, 'Pouncing Trap'); assert.equal(dmgOn(s, 1), 30 + 130);
});

test('Deluxe Bomb: l’attaccante prende 12 segnalini e la Bomb va negli scarti', () => {
  let s = at([['Regigigas', 2]], [['Mega Kangaskhan ex', 2], ['Deluxe Bomb', 1]], ['Regigigas', 'Mega Kangaskhan ex']);
  s = energize(s, '0:active', 'Psychic Energy', 4);
  const b = find(s, 1, 'deck', 'Deluxe Bomb'); s.players[1].deck.splice(s.players[1].deck.indexOf(b), 1); s.players[1].active.tools.push(b);
  s = atk(s, 'Jewel Breaker');
  assert.equal(s.players[0].active.damage, 120); assert.equal(s.players[1].active.tools.length, 0); assert.ok(s.players[1].discard.includes(b));
});

test('Togekiss, Wonder Kiss: quando l’attivo avversario va KO si lancia la moneta per un premio in più', () => {
  let s = at([['Regigigas', 2], ['Togepi', 1], ['Togetic', 1], ['Togekiss', 1]], [['Budew', 4]], ['Regigigas', 'Budew'], [['Togepi'], ['Budew']]);
  s = onTop(s, '0:bench:0', 'Togetic'); s = onTop(s, '0:bench:0', 'Togekiss'); s = energize(s, '0:active', 'Psychic Energy', 4);
  const r = res(s, { type: 'attack', name: 'Jewel Breaker' });
  assert.ok(r.log.some(l => /Wonder Kiss/.test(l)));
  assert.ok([4, 5].includes(r.state.players[0].prizes.length));
});

test('Team Rocket’s Venture Bomb: 2 segnalini a un Pokémon avversario (testa) o al tuo attivo (croce)', () => {
  let s = at([['Budew', 2], ["Team Rocket's Venture Bomb", 2]], [['Mega Kangaskhan ex', 2]], ['Budew', 'Mega Kangaskhan ex']);
  const c = give(s, 0, "Team Rocket's Venture Bomb");
  s = A(s, { type: 'playTrainer', card: c }).state; if (s.pending) s = choose(s, ['1:active']);
  assert.equal(s.players[0].active === null ? 20 : s.players[0].active.damage + dmgOn(s, 1), 20);
});

test('Morty’s Conviction: scarti una carta e peschi una carta per ogni Pokémon in panchina dell’avversario', () => {
  let s = at([['Budew', 2], ["Morty's Conviction", 2]], [['Budew', 4]], ['Budew', 'Budew'], [[], ['Budew', 'Budew']]);
  s.players[0].hand = []; const c = give(s, 0, "Morty's Conviction");
  fails(s, { type: 'playTrainer', card: c }, /scartare/);
  give(s, 0, 'Psychic Energy'); give(s, 0, 'Psychic Energy');
  s = A(s, { type: 'playTrainer', card: c }).state; s = choose(s, [s.pending.options[0]]);
  assert.equal(s.players[0].hand.length, 1 + 2);
});

test('Ruffian: scarta un Oggetto e un’Energia speciale da un Pokémon dell’avversario', () => {
  let s = at([['Budew', 2], ['Ruffian', 1]], [['Mega Kangaskhan ex', 2], ['Handheld Fan', 1], ['Mist Energy', 2]], ['Budew', 'Mega Kangaskhan ex']);
  const O = s.players[1], fan = find(s, 1, 'deck', 'Handheld Fan'), me = find(s, 1, 'deck', 'Mist Energy');
  O.deck.splice(O.deck.indexOf(fan), 1); O.active.tools.push(fan); O.deck.splice(O.deck.indexOf(me), 1); O.active.energy.push(me);
  s = end(s); s = end(s);   // a Supporter in Blu's next turn
  const c = give(s, 0, 'Ruffian'); s = A(s, { type: 'playTrainer', card: c }).state; s = choose(s, ['1:active']);
  assert.equal(s.players[1].active.tools.length, 0); assert.equal(s.players[1].active.energy.length, 0);
  assert.ok(s.players[1].discard.includes(fan) && s.players[1].discard.includes(me));
});

test('Backtrack Badge: dopo le monete di un attacco di un Pokémon Incolore puoi rilanciarle, una volta per turno', () => {
  const setup = () => { let s = at([['Mega Kangaskhan ex', 2], ['Backtrack Badge', 1]], [['Mega Kangaskhan ex', 2]], ['Mega Kangaskhan ex', 'Mega Kangaskhan ex']);
    s = energize(s, '0:active', 'Psychic Energy', 3);
    const b = give(s, 0, 'Backtrack Badge'); return A(s, { type: 'playTrainer', card: b, target: '0:active' }).state; };
  // no: the results stay
  let s = A(setup(), { type: 'attack', name: 'Rapid-Fire Combo' }).state;
  assert.equal(s.pending.kind, 'option'); assert.match(s.pending.prompt, /^Backtrack Badge/);
  const first = dmgOn(s, 1);
  s = choose(s, ['no']);
  assert.equal(s.pending, null); assert.equal(dmgOn(s, 1), first); assert.equal(s.bt, null);
  // yes: back to before the attack, the coins are flipped again (and not a third time)
  let t = A(setup(), { type: 'attack', name: 'Rapid-Fire Combo' }).state;
  const energy = t.players[0].active.energy.length;
  t = choose(t, ['si']);
  assert.equal(t.pending, null, 'una sola volta per turno');
  assert.equal(t.players[0].active.energy.length, energy);
  assert.equal((dmgOn(t, 1) - 200) % 50, 0);
  assert.equal(t.players[0].backtrackOn, t.turn);
  assert.equal(t.attacked, true);
});

test('Backtrack Badge: niente domanda per un Pokémon non Incolore o per un attacco senza monete', () => {
  let s = at([['Paldean Tauros', 2], ['Backtrack Badge', 1], ['Fire Energy', 6]], [['Mega Kangaskhan ex', 2]], ['Paldean Tauros', 'Mega Kangaskhan ex']);
  s = energize(s, '0:active', 'Fire Energy', 3); s = A(s, { type: 'playTrainer', card: give(s, 0, 'Backtrack Badge'), target: '0:active' }).state;
  s = atk(s, 'Spirited Tackle'); assert.equal(s.pending, null);
  let t = at([['Mega Kangaskhan ex', 2], ['Backtrack Badge', 1]], [['Mega Kangaskhan ex', 2]], ['Mega Kangaskhan ex', 'Mega Kangaskhan ex']);
  t = energize(t, '0:active', 'Psychic Energy', 3); t = A(t, { type: 'playTrainer', card: give(t, 0, 'Backtrack Badge'), target: '0:active' }).state;
  const other = db.get(t.instances[t.players[0].active.cards.at(-1)]).attacks.find(a => a.name !== 'Rapid-Fire Combo');
  if (other) { t = A(t, { type: 'attack', name: other.name, force: true }).state; assert.ok(!t.pending || !/Backtrack/.test(t.pending.prompt || '')); }
});
