// Pokémon Tools, Stadiums and special Energy: what changes while they are in play, and the Stadiums a player uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, deckOf, find, A, fails, give, hand, play } from './helpers.js';
import { hpOf, benchMax } from '../src/engine.js';

const nameOf = (s, i) => db.get(s.instances[i]).name;
const choose = (s, picks) => A(s, { type: 'choose', picks }).state;
const end = s => A(s, { type: 'endTurn' }).state;
// a game at Blu's turn 3 (Blu = 0, Rosso = 1)
function at(d0, d1, active, bench = [[], []]) { return end(end(play(deckOf(d0), deckOf(d1), { active, bench }))); }
// put a Stadium in play without playing it (to arrange a situation)
function stadium(s, name, p = 0) { const i = 'st' + Object.keys(s.instances).length; s.instances[i] = db.byName(name).id; s.stadium = { card: i, owner: p }; return s; }
// put an evolution from the deck on top of a Pokémon in play
function onTop(s, ref, name) { const p = +ref[0], P = s.players[p], i = find(s, p, 'deck', name); P.deck.splice(P.deck.indexOf(i), 1); slotOf(s, ref).cards.push(i); return s; }
const slotOf = (s, ref) => { const [p, z, i] = ref.split(':'); return z === 'active' ? s.players[+p].active : s.players[+p].bench[+i]; };
function attach(s, ref, name) { const [p] = ref.split(':'), P = s.players[+p], z = ['deck', 'hand', 'prizes'].find(z => find(s, +p, z, name)), i = find(s, +p, z, name); P[z].splice(P[z].indexOf(i), 1); slotOf(s, ref).energy.push(i); return s; }
const use = s => A(s, { type: 'useStadium' }).state;

test('Hero’s Cape: +100 PS; Jamming Tower annulla gli Oggetti Pokémon', () => {
  let s = at([['Budew', 4], "Hero's Cape", 'Jamming Tower'], [['Budew', 4]], ['Budew', 'Budew']);
  const base = hpOf(s, db, s.players[0].active);
  s = A(s, { type: 'playTrainer', card: give(s, 0, "Hero's Cape"), target: '0:active' }).state;
  assert.equal(hpOf(s, db, s.players[0].active), base + 100);
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Jamming Tower') }).state;
  assert.equal(hpOf(s, db, s.players[0].active), base);
});

test('Area Zero Underdepths: 8 posti in panchina con un Pokémon Tera in gioco', () => {
  let s = at([['Teal Mask Ogerpon ex', 2], ['Budew', 8]], [['Budew', 4]], ['Budew', 'Budew'], [['Budew', 'Budew', 'Budew', 'Budew', 'Budew'], []]);
  fails(s, { type: 'bench', card: give(s, 0, 'Teal Mask Ogerpon ex') }, /piena/);
  stadium(s, 'Area Zero Underdepths', 1);
  assert.equal(benchMax(s, db, 0), 5);   // no Tera yet
  s.players[0].bench.pop(); s = A(s, { type: 'bench', card: give(s, 0, 'Teal Mask Ogerpon ex') }).state;
  assert.equal(benchMax(s, db, 0), 8); assert.equal(benchMax(s, db, 1), 5);
  s = A(s, { type: 'bench', card: give(s, 0, 'Budew') }).state;
  assert.equal(s.players[0].bench.length, 6);
});

test('Risky Ruins: 2 segnalini sui Pokémon Base non Oscurità messi in panchina', () => {
  let s = at([['Budew', 4], ['Zorua', 2]], [['Budew', 4]], ['Budew', 'Budew']);
  stadium(s, 'Risky Ruins');
  s = A(s, { type: 'bench', card: give(s, 0, 'Budew') }).state;
  s = A(s, { type: 'bench', card: give(s, 0, 'Zorua') }).state;
  assert.equal(s.players[0].bench[0].damage, 20); assert.equal(s.players[0].bench[1].damage, 0);
});

test('Forest of Vitality: un Pokémon Erba si evolve nel turno in cui è stato messo in gioco', () => {
  let s = at([['Bulbasaur', 3], ['Ivysaur', 2], ['Dreepy', 2], ['Drakloak', 2]], [['Budew', 4]], ['Bulbasaur', 'Budew']);
  s = A(s, { type: 'bench', card: give(s, 0, 'Bulbasaur') }).state;
  s = A(s, { type: 'bench', card: give(s, 0, 'Dreepy') }).state;
  fails(s, { type: 'evolve', card: give(s, 0, 'Ivysaur'), target: '0:bench:0' }, /messo in gioco in questo turno/);
  stadium(s, 'Forest of Vitality');
  s = A(s, { type: 'evolve', card: hand(s, 0, 'Ivysaur'), target: '0:bench:0' }).state;
  assert.equal(nameOf(s, s.players[0].bench[0].cards.at(-1)), 'Ivysaur');
  fails(s, { type: 'evolve', card: give(s, 0, 'Drakloak'), target: '0:bench:1' }, /messo in gioco/);   // not a Grass Pokémon
});

test('Energie speciali: Telepathic Psychic mette in panchina, Enriching pesca 4, Team Rocket’s solo sul Team Rocket', () => {
  let s = at([['Abra', 4], ['Duskull', 2], 'Telepathic Psychic Energy', 'Enriching Energy', "Team Rocket's Energy"], [['Budew', 4]], ['Abra', 'Budew']);
  fails(s, { type: 'attachEnergy', card: give(s, 0, "Team Rocket's Energy"), target: '0:active' }, /Team Rocket/);
  s = A(s, { type: 'attachEnergy', card: give(s, 0, 'Telepathic Psychic Energy'), target: '0:active' }).state;
  assert.ok(s.pending.options.every(i => ['Abra', 'Duskull'].includes(nameOf(s, i)))); assert.equal(s.pending.max, 2);
  s = choose(s, s.pending.options.slice(0, 2));
  assert.equal(s.players[0].bench.length, 2);
  s = end(end(s)); const n = s.players[0].hand.length;
  s = A(s, { type: 'attachEnergy', card: give(s, 0, 'Enriching Energy'), target: '0:active' }).state;
  assert.equal(s.players[0].hand.length, n + 4);
});

test('Ignition Energy: scartata alla fine del tuo turno', () => {
  let s = at([['Dreepy', 4], 'Ignition Energy'], [['Budew', 4]], ['Dreepy', 'Budew']);
  s = A(s, { type: 'attachEnergy', card: give(s, 0, 'Ignition Energy'), target: '0:active' }).state;
  assert.equal(s.players[0].active.energy.length, 1);
  s = end(s);
  assert.equal(s.players[0].active.energy.length, 0); assert.ok(find(s, 0, 'discard', 'Ignition Energy'));
});

test('Prism Tower: una volta per turno per ciascun giocatore, scarta 2 e pesca 1', () => {
  let s = at([['Budew', 4], 'Prism Tower'], [['Budew', 4]], ['Budew', 'Budew']);
  fails(s, { type: 'useStadium' }, /Stadio/);
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Prism Tower') }).state;
  const n = s.players[0].hand.length;
  s = use(s); s = choose(s, s.pending.options.slice(0, 2));
  assert.equal(s.players[0].hand.length, n - 1);
  fails(s, { type: 'useStadium' }, /già usato/);
  s = end(s); const m = s.players[1].hand.length;
  s = use(s); s = choose(s, s.pending.options.slice(0, 2));
  assert.equal(s.players[1].hand.length, m - 1);
});

test('Lumiose City: un Pokémon Base in panchina, poi il turno finisce', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew']);
  stadium(s, 'Lumiose City', 1);
  s = use(s); s = choose(s, [s.pending.options[0]]);
  assert.equal(s.players[0].bench.length, 1); assert.equal(s.current, 1);
});

test('Team Rocket’s Factory: pesca 2 solo dopo un Aiuto del Team Rocket', () => {
  let s = at([['Budew', 4], "Team Rocket's Petrel"], [['Budew', 4]], ['Budew', 'Budew']);
  stadium(s, "Team Rocket's Factory", 1);
  fails(s, { type: 'useStadium' }, /Team Rocket/);
  s = A(s, { type: 'playTrainer', card: give(s, 0, "Team Rocket's Petrel") }).state;
  const n = s.players[0].hand.length; s = use(s);
  assert.equal(s.players[0].hand.length, n + 2);
});

test('Grand Tree: Base → Fase 1 → Fase 2 dal mazzo, non sul Pokémon appena messo in gioco', () => {
  let s = at([['Dreepy', 2], ['Drakloak', 2], ['Dragapult ex', 2]], [['Budew', 4]], ['Dreepy', 'Budew']);
  stadium(s, 'Grand Tree');
  s = A(s, { type: 'bench', card: give(s, 0, 'Dreepy') }).state;
  s = use(s);
  assert.deepEqual(s.pending.options, ['0:active']);
  s = choose(s, ['0:active']); s = choose(s, [s.pending.options[0]]); s = choose(s, [s.pending.options[0]]);
  assert.equal(nameOf(s, s.players[0].active.cards.at(-1)), 'Dragapult ex'); assert.equal(s.players[0].active.cards.length, 3);
});

test('Stadi che tolgono le Abilità: Team Rocket’s Watchtower sui Pokémon Incolore', () => {
  let s = at([['Mega Kangaskhan ex', 2]], [['Budew', 4]], ['Mega Kangaskhan ex', 'Budew']);
  stadium(s, "Team Rocket's Watchtower", 1);
  fails(s, { type: 'ability', target: '0:active', name: 'Run Errand' }, /non ha Abilità/);
});

test('Festival Grounds e Mist Energy: niente condizioni speciali', () => {
  let s = at([['Munkidori', 2], ['Darkness Energy', 4]], [['Mega Kangaskhan ex', 4], 'Mist Energy'], ['Munkidori', 'Mega Kangaskhan ex']);
  attach(s, '1:active', 'Mist Energy');
  s = A(s, { type: 'attack', name: 'Mind Bend', force: true }).state;
  assert.equal(s.players[1].active.cond.rot, '');
  let t = at([['Budew', 4]], [['Budew', 4], 'Festival Grounds'], ['Budew', 'Budew']);
  stadium(t, 'Festival Grounds', 1); attach(t, '1:active', 'Psychic Energy');
  fails(t, { type: 'condition', target: '1:active', cond: 'asleep' }, /condizioni speciali/);
});

test('Legendary Trench: le cure valgono il doppio', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew']);
  stadium(s, 'Legendary Trench'); s.players[0].active.damage = 50;
  s = A(s, { type: 'damage', target: '0:active', amount: -20 }).state;
  assert.equal(s.players[0].active.damage, 10);
});

test('Battle Cage: niente segnalini sulla panchina avversaria da Abilità e attacchi', () => {
  let s = at([['Dreepy', 2], 'Drakloak', 'Dragapult ex'], [['Mega Kangaskhan ex', 4], ['Budew', 2]], ['Dreepy', 'Mega Kangaskhan ex'], [[], ['Budew']]);
  onTop(onTop(s, '0:active', 'Drakloak'), '0:active', 'Dragapult ex'); stadium(s, 'Battle Cage', 1);
  s = A(s, { type: 'attack', name: 'Phantom Dive', force: true }).state;
  if (s.pending) s = choose(s, Array(6).fill('1:bench:0'));
  assert.equal(s.players[1].bench[0].damage, 0);
});

test('Premium Power Pro: +30 ai Pokémon Lotta, si somma giocandone più di uno', () => {
  let s = at([['Budew', 4], ['Premium Power Pro', 2]], [['Budew', 4]], ['Budew', 'Budew']);
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Premium Power Pro') }).state;
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Premium Power Pro') }).state;
  assert.equal(s.players[0].proBoostOn, s.turn); assert.equal(s.players[0].proBoostN, 2);
});
