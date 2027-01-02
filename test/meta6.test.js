// The cards of the meta that were still done by hand (a search of the 69 archetype lists, 1/1/2027).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, deckOf, A, fails, play } from './helpers.js';
import { isPokemon } from '../src/cards.js';
import { attackCost, attacksOf, hpOf } from '../src/engine.js';

let uid = 0;
const end = s => A(s, { type: 'endTurn' }).state;
const at = () => end(end(play(deckOf([['Budew', 4]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'], bench: [['Budew'], ['Budew']] })));
const make = (s, name, id) => { const i = 'y' + uid++; s.instances[i] = id || db.byName(name).id; return i; };
// a Pokémon made from nothing: its cards from the Basic up
const become = (s, sl, ...names) => { sl.cards = names.map(n => n.includes('|') ? make(s, null, n) : make(s, n)); return sl; };
const atk = (s, name) => A(s, { type: 'attack', name, force: true }).state;
const choose = (s, picks) => A(s, { type: 'choose', picks }).state;
const top = (s, sl) => db.get(s.instances[sl.cards.at(-1)]).name;
const big = (s, p = 0) => become(s, s.players[p].active, 'N\'s Zekrom');
const id = (name, ab) => db.cardsNamed(name).find(c => c.abilities.some(a => a.name === ab)).id;

test('Pecharunt, Final Chain: KO da un attacco, il suo giocatore cerca una carta, poi sceglie il nuovo attivo', () => {
  const s = at(); big(s); s.players[1].active.cards = [make(s, null, id('Pecharunt', 'Final Chain'))];
  let t = atk(s, 'Rampaging Thunder');
  assert.equal(t.pending.type, 'choice'); assert.equal(t.pending.player, 1); assert.equal(t.pending.options.length, t.players[1].deck.length); assert.equal(t.players[0].prizes.length, 5);
  const n = t.players[1].hand.length, c = t.pending.options[3];
  t = choose(t, [c]); assert.ok(t.players[1].hand.includes(c)); assert.equal(t.players[1].hand.length, n + 1);
  assert.deepEqual(t.pending, { type: 'promote', players: [1] });
  t = A(t, { type: 'promote', player: 1, bench: 0 }).state; t = end(t); assert.equal(t.current, 1);
  // not when the Knock Out is not from an attack, also if it was hit in this turn
  const u = at(); u.players[1].active.cards = [make(u, null, id('Pecharunt', 'Final Chain'))]; u.players[1].active.damage = 70; u.players[1].active.hitOn = u.turn; u.players[1].active.cond.poisoned = true;
  const v = end(u); assert.equal(v.pending.type, 'promote');
});
test('Pecharunt, Final Chain: a partita finita non chiede nulla', () => {
  const s = at(); big(s); s.players[1].active.cards = [make(s, null, id('Pecharunt', 'Final Chain'))]; s.players[0].prizes = s.players[0].prizes.slice(0, 1);
  const t = atk(s, 'Rampaging Thunder'); assert.equal(t.phase, 'over'); assert.equal(t.winner, 0); assert.equal(t.pending, null);
});
test('Maractus, Exploding Needles: 6 segnalini a chi lo manda KO con un attacco', () => {
  const s = at(); big(s); s.players[1].active.cards = [make(s, null, id('Maractus', 'Exploding Needles'))];
  const t = atk(s, 'Rampaging Thunder'); assert.equal(t.players[0].active.damage, 60); assert.equal(t.players[0].prizes.length, 5);
  // both Knocked Out: one prize each
  const u = at(); big(u); u.players[0].active.damage = hpOf(u, db, u.players[0].active) - 60; u.players[1].active.cards = [make(u, null, id('Maractus', 'Exploding Needles'))];
  const v = atk(u, 'Rampaging Thunder'); assert.equal(v.players[0].active, null); assert.equal(v.players[1].prizes.length, 5); assert.deepEqual(v.pending.players, [0, 1]);
});
test('Survival Brace: a PS pieni resta a 10 PS, poi va negli scarti', () => {
  const brace = (s, dmg) => { become(s, s.players[1].active, 'Decidueye ex'); s.players[1].active.damage = dmg; s.players[1].active.tools.push(make(s, 'Survival Brace')); become(s, s.players[0].active, 'Mega Zygarde ex'); s.players[0].active.tools.push(make(s, 'Core Memory')); return atk(s, 'Geobuster'); };
  const t = brace(at(), 0); assert.equal(t.players[1].active.damage, 310); assert.equal(t.players[1].active.tools.length, 0); assert.ok(t.players[1].discard.some(i => db.get(t.instances[i]).name === 'Survival Brace'));
  assert.equal(brace(at(), 10).players[1].active, null);
});
test("Decidueye ex, Sniper's Eye: con 4 carte in mano all’avversario niente Incolore nel costo", () => {
  const s = at(), sl = become(s, s.players[0].active, 'Decidueye ex'), a = attacksOf(s, db, sl)[0], O = s.players[1];
  while (O.hand.length < 4) O.hand.push(O.deck.pop()); O.hand.splice(4);
  assert.deepEqual(attackCost(s, db, sl, a), ['Grass']);
  O.hand.pop(); assert.equal(attackCost(s, db, sl, a).length, 4);
});
test('Vivillon, Grand Wing: la mano dell’avversario in fondo al mazzo, poi 4 carte', () => {
  const s = at(), O = s.players[1]; s.players[0].bench[0].cards = [make(s, null, id('Vivillon', 'Grand Wing'))];
  while (O.hand.length < 6) O.hand.push(O.deck.pop());
  const old = [...O.hand], first = O.deck.slice(0, 4), n = O.deck.length, use = { type: 'ability', target: '0:bench:0', name: 'Grand Wing' };
  const t = A(s, use).state; assert.deepEqual(t.players[1].hand, first); assert.equal(t.players[1].deck.length, n + old.length - 4); assert.deepEqual([...t.players[1].deck.slice(-old.length)].sort(), old.sort());
  fails(t, use); O.hand.splice(0); fails(s, use);
});
test('Mamoswine ex, Mammoth Hauler: un Pokémon dal mazzo, una volta per turno', () => {
  const s = at(); s.players[0].bench[0].cards = [make(s, null, id('Mamoswine ex', 'Mammoth Hauler'))];
  const use = { type: 'ability', target: '0:bench:0', name: 'Mammoth Hauler' }, t = A(s, use).state, c = t.pending.options[0];
  assert.ok(t.pending.options.every(i => isPokemon(db.get(t.instances[i]))));
  const u = choose(t, [c]); assert.ok(u.players[0].hand.includes(c)); fails(u, use);
});
test('Relicanth, Memory Dive: gli attacchi delle carte da cui si è evoluto, con il loro effetto', () => {
  const s = at(), sl = become(s, s.players[0].active, 'Dreepy', 'Drakloak', 'Dragapult ex'), own = attacksOf(s, db, sl).map(a => a.name);
  s.players[0].bench[0].cards = [make(s, null, id('Relicanth', 'Memory Dive'))];
  const all = attacksOf(s, db, sl); assert.deepEqual(all.slice(0, own.length).map(a => a.name), own); assert.ok(all.some(a => a.by === 'Drakloak')); assert.ok(all.some(a => a.by === 'Dreepy'));
  const a = all.find(x => x.by === 'Dreepy'), t = atk(s, a.name); assert.equal(t.players[1].active ? t.players[1].active.damage : 999, parseInt(a.damage, 10) >= 30 ? 999 : parseInt(a.damage, 10));
  sl.cards.splice(1, 1); assert.ok(!attacksOf(s, db, sl).some(x => x.by === 'Drakloak'));   // evolved with Rare Candy: no Drakloak under it
  s.stadium = { card: make(s, "Team Rocket's Watchtower"), owner: 0 }; assert.ok(attacksOf(s, db, sl).length > own.length);   // Relicanth is not Colorless
});
test('Mega Rayquaza Cap, Delta Gift: un’Energia base dal mazzo per ogni Pokémon che ne ha una', () => {
  const s = at(), P = s.players[0]; P.active.tools.push(make(s, 'Mega Rayquaza Cap')); P.bench[0].tools.push(make(s, 'Mega Rayquaza Cap'));
  for (const n of ['Fire Energy', 'Lightning Energy', 'Fire Energy']) P.deck.push(make(s, n));
  let t = atk(s, 'Delta Gift'); const n = t.pending.options.length; assert.ok(n >= 3);
  t = choose(t, [t.pending.options[0]]); assert.equal(t.pending.options.length, n - 1); t = choose(t, [t.pending.options[0]]);
  assert.equal(t.pending, null); assert.equal(t.players[0].active.energy.length, 1); assert.equal(t.players[0].bench[0].energy.length, 1);
  s.stadium = { card: make(s, 'Jamming Tower'), owner: 0 }; assert.ok(!attacksOf(s, db, P.active).some(a => a.name === 'Delta Gift'));
});
test('Area Zero Underdepths: quando finisce, ognuno scarta fino a 5; prima chi l’aveva giocato', () => {
  const s = at(), full = (p, n) => { while (s.players[p].bench.length < n) { const i = make(s, 'Budew'); s.players[p].bench.push({ cards: [i], energy: [make(s, 'Fire Energy')], tools: [], damage: 0, cond: { rot: '' }, playedTurn: 1, evolvedTurn: 0, fx: {}, ab: {} }); } };
  s.stadium = { card: make(s, 'Area Zero Underdepths'), owner: 1 }; s.players.forEach(P => become(s, P.active, 'Teal Mask Ogerpon ex')); full(0, 6); full(1, 8);
  const cage = make(s, 'Battle Cage'); s.players[0].hand.push(cage);
  let t = A(s, { type: 'playTrainer', card: cage }).state;
  assert.equal(t.pending.player, 1); assert.equal(t.pending.min, 3); fails(t, { type: 'endTurn' }); fails(t, { type: 'choose', picks: ['1:bench:0'] });
  const keep = t.players[1].bench.filter((_, i) => ![0, 3, 7].includes(i)).map(b => b.cards[0]), prizes = t.players[0].prizes.length, d = t.players[1].discard.length;
  t = choose(t, ['1:bench:0', '1:bench:3', '1:bench:7']);
  assert.deepEqual(t.players[1].bench.map(b => b.cards[0]), keep); assert.equal(t.players[0].prizes.length, prizes); assert.ok(t.players[1].discard.length >= d + 5);
  assert.equal(t.pending.player, 0); t = choose(t, ['0:bench:5']); assert.equal(t.pending, null); assert.equal(t.players[0].bench.length, 5); assert.equal(t.current, 0); end(t);
});
test('Area Zero Underdepths: l’ultimo Tera va KO da attivo, prima si scarta fino a 5, poi si sceglie il nuovo attivo', () => {
  const s = at(); big(s); s.stadium = { card: make(s, 'Area Zero Underdepths'), owner: 0 }; become(s, s.players[1].active, 'Teal Mask Ogerpon ex');
  while (s.players[1].bench.length < 7) s.players[1].bench.push({ ...structuredClone(s.players[1].bench[0]), cards: [make(s, 'Budew')] });
  let t = atk(s, 'Rampaging Thunder'); assert.equal(t.pending.type, 'choice'); assert.equal(t.pending.min, 2);
  t = choose(t, ['1:bench:5', '1:bench:6']); assert.deepEqual(t.pending, { type: 'promote', players: [1] }); assert.equal(t.players[1].bench.length, 5);
  // with another Tera Pokémon on the Bench the 8 places stay
  become(s, s.players[1].bench[0], 'Teal Mask Ogerpon ex'); assert.equal(atk(s, 'Rampaging Thunder').pending.type, 'promote');
});
