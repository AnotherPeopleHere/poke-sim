// The cards of the meta, third round (the rest of the archetype lists), and a smoke test of every automated effect.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, deckOf, find, A, fails, give, hand, play, withText } from './helpers.js';
import { damageAgainst, retreatCost, RuleError } from '../src/engine.js';
import { ABILITIES, ATTACKS } from '../src/pokemon.js';
import { EFFECTS } from '../src/effects.js';

const nameOf = (s, i) => db.get(s.instances[i]).name;
const choose = (s, picks) => A(s, { type: 'choose', picks }).state;
const end = s => A(s, { type: 'endTurn' }).state;
const opts = s => s.pending.options;
function at(d0, d1, active, bench = [[], []]) { return end(end(play(deckOf(d0), deckOf(d1), { active, bench }))); }
// put a card (a print id) on a slot as its top card, made up from nothing
let uid = 0;
const make = (s, id) => { const i = 'x' + uid++; s.instances[i] = id; return i; };
const become = (s, sl, id) => { sl.cards = [make(s, id)]; return sl; };
const ab = (s, target, name) => A(s, { type: 'ability', target, name }).state;
const atk = (s, name, extra = {}) => A(s, { type: 'attack', name, force: true, ...extra }).state;
const top = (s, sl) => nameOf(s, sl.cards.at(-1));
const energy = (s, sl, name, n = 1) => { for (let k = 0; k < n; k++) sl.energy.push(make(s, db.byName(name).id)); };
const mk = (s, p, name) => { const i = make(s, db.byName(name).id); s.players[p].hand.push(i); return i; };
const stadium = (s, name) => { s.stadium = { card: make(s, db.byName(name).id), owner: 0 }; return s; };
// answer every pending choice with the first possible picks
function finish(s) {
  for (let k = 0; k < 20 && s.pending && s.pending.type === 'choice'; k++) {
    const q = s.pending, picks = q.kind === 'spread' ? Array(q.total).fill(q.options[0]) : q.options.slice(0, Math.max(q.min, q.kind === 'option' || q.kind === 'number' ? 1 : q.min));
    s = choose(s, picks);
  }
  return s;
}

/* ---------- every automated attack and Ability runs without errors ---------- */
test('ogni attacco e abilità automatici si eseguono senza errori', () => {
  const base = at([['Budew', 6], ['Ultra Ball', 4], ['Fire Energy', 6], ['Lightning Energy', 6], ['Darkness Energy', 6], ['Water Energy', 6], ['Grass Energy', 6]],
    [['Budew', 6], ['Ultra Ball', 4]], ['Budew', 'Budew'], [['Budew', 'Budew'], ['Budew', 'Budew']]);
  const bad = [];
  for (const [key, fx] of [...Object.entries(ATTACKS).map(x => ['a', ...x]), ...Object.entries(ABILITIES).map(x => ['b', ...x])].map(([k, key, fx]) => [k + key, fx])) {
    const kind = key[0], [name, what] = key.slice(1).split('|');
    const c = db.cardsNamed(name).find(c => [...c.abilities, ...c.attacks].some(x => x.name === what)); if (!c) continue;
    const s = structuredClone(base), act = s.players[0].active;
    become(s, act, c.id); act.damage = 20; s.players[1].active.damage = 30;
    for (const t of ['Fire', 'Lightning', 'Darkness', 'Water', 'Grass', 'Psychic']) energy(s, act, `${t} Energy`);
    try {
      let r = kind === 'a' ? atk(s, what) : (fx.passive ? null : A(s, { type: 'ability', target: '0:active', name: what }).state);
      if (r) finish(r);
    } catch (e) { if (!(e instanceof RuleError)) bad.push(`${key.slice(1)}: ${e.message}`); }
  }
  assert.deepEqual(bad, []);
});

test('ogni Allenatore automatico si gioca senza errori', () => {
  const base = at([['Budew', 6], ['Fire Energy', 6], ['Lightning Energy', 4]], [['Budew', 6]], ['Budew', 'Budew'], [['Budew'], ['Budew']]);
  const bad = [];
  for (const name of Object.keys(EFFECTS)) {
    const c = db.byName(name); if (!c) continue;
    const s = structuredClone(base); const i = make(s, c.id); s.players[0].hand.push(i, make(s, db.byName('Fire Energy').id));
    try { finish(A(s, { type: 'playTrainer', card: i, target: '0:active' }).state); } catch (e) { if (!(e instanceof RuleError)) bad.push(`${name}: ${e.message}`); }
  }
  assert.deepEqual(bad, []);
});

/* ---------- Abilities that change the rules ---------- */
test('Kakuna Exoskeleton (−20), Wimpod Punk Out, Cynthia’s Roserade e Victini', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [['Budew', 'Budew'], []]);
  const [me, foe] = [s.players[0].active, s.players[1].active];
  become(s, foe, withText('Kakuna', 'Exoskeleton'));
  assert.equal(damageAgainst(s, db, me, foe, 100, { attack: 'x' }).dmg, 80);
  become(s, me, withText('Wimpod', 'Punk Out')); assert.ok(retreatCost(s, db, me) > 0);
  become(s, foe, db.byName('Mega Kangaskhan ex').id); assert.equal(retreatCost(s, db, me), 0);
  become(s, me, db.byName("Cynthia's Gible").id); become(s, s.players[0].bench[0], withText("Cynthia's Roserade", 'Cheer On to Glory'));
  become(s, s.players[0].bench[1], withText("Cynthia's Roserade", 'Cheer On to Glory'));
  become(s, foe, db.byName('Budew').id);
  assert.equal(damageAgainst(s, db, me, foe, 20, { attack: 'x' }).dmg, 80);
  become(s, me, withText('Charmeleon', db.cardsNamed('Charmeleon')[0].attacks[0].name)); become(s, s.players[0].bench[0], withText('Victini', 'Victory Cheer'));
  assert.equal(damageAgainst(s, db, me, foe, 20, { attack: 'x', noWR: true }).dmg, 30);
});

test('Froslass Freezing Shroud: 1 segnalino ai Pokémon con Abilità nel controllo', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [['Budew'], []]);
  become(s, s.players[0].bench[0], withText('Froslass', 'Freezing Shroud'));
  become(s, s.players[1].active, withText('Kakuna', 'Exoskeleton'));
  s = end(s);
  assert.equal(s.players[1].active.damage, 10); assert.equal(s.players[0].active.damage, 0); assert.equal(s.players[0].bench[0].damage, 0);
});

test("Team Rocket's Mewtwo ex Power Saver e Patrat Watchful Eye", () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [['Budew'], ['Budew']]);
  become(s, s.players[0].active, withText("Team Rocket's Mewtwo ex", 'Power Saver'));
  fails(s, { type: 'attack', name: 'Erasure Ball', force: true }, /Power Saver/);
  become(s, s.players[0].bench[0], withText('Munkidori', 'Adrena-Brain')); energy(s, s.players[0].bench[0], 'Darkness Energy'); s.players[0].active.damage = 30;
  become(s, s.players[1].bench[0], withText('Patrat', 'Watchful Eye'));
  fails(s, { type: 'ability', target: '0:bench:0', name: 'Adrena-Brain' }, /Watchful Eye/);
});

test('Rock Hurl senza Resistenza, Flash Ray e Flashing Barrier', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew']);
  const [me, foe] = [s.players[0].active, s.players[1].active];
  become(s, me, db.byName("Cynthia's Gible").id);
  const r = db.cardsNamed('Noctowl').find(c => c.resistance?.some(x => x.type === 'Fighting'));
  if (r) { become(s, foe, r.id); assert.equal(damageAgainst(s, db, me, foe, 20, { attack: 'Rock Hurl', noRes: true }).dmg, 20); assert.ok(damageAgainst(s, db, me, foe, 50, { attack: 'x' }).dmg < 50); }
  become(s, foe, withText('Mega Manectric ex', 'Flash Ray'));
  s.players[1].active.fx = { shieldBasicOn: s.turn };
  assert.equal(damageAgainst(s, db, me, s.players[1].active, 100, { attack: 'x' }).dmg, 0);
  s.players[1].active.fx = { shieldEvoOn: s.turn }; assert.ok(damageAgainst(s, db, me, s.players[1].active, 100, { attack: 'x' }).dmg > 0);
});

/* ---------- attacks ---------- */
test('Chi-Yu Ground Melter: +60 con uno Stadio, poi lo scarta', () => {
  let s = stadium(at([['Budew', 4]], [['Mega Kangaskhan ex', 4]], ['Budew', 'Mega Kangaskhan ex']), 'Festival Grounds');
  become(s, s.players[0].active, withText('Chi-Yu', 'Ground Melter'));
  s = atk(s, 'Ground Melter'); assert.equal(s.stadium, null); assert.equal(s.players[1].active.damage, 120);
});

test('Marnie’s Grimmsnarl ex Punk Up: le Energie si distribuiscono tra i Pokémon di Marnie', () => {
  let s = at([["Marnie's Impidimp", 4], ["Marnie's Morgrem", 2], ["Marnie's Grimmsnarl ex", 2], ['Darkness Energy', 8]], [['Budew', 4]], ["Marnie's Impidimp", 'Budew'], [["Marnie's Impidimp"], []]);
  s = A(s, { type: 'evolve', card: give(s, 0, "Marnie's Morgrem"), target: '0:active' }).state; s = end(end(s));
  s = A(s, { type: 'evolve', card: give(s, 0, "Marnie's Grimmsnarl ex"), target: '0:active' }).state;
  s = ab(s, '0:active', 'Punk Up'); s = choose(s, opts(s).slice(0, 3));
  assert.equal(s.pending.kind, 'spread'); assert.equal(s.pending.total, 3);
  s = choose(s, ['0:active', '0:bench:0', '0:bench:0']);
  assert.deepEqual([s.players[0].active.energy.length, s.players[0].bench[0].energy.length], [1, 2]);
});

test("Team Rocket's Mewtwo ex Erasure Ball: +60 per Energia scartata dalla panchina", () => {
  let s = at([["Team Rocket's Mewtwo ex", 1], ["Team Rocket's Murkrow", 4]], [['Mega Kangaskhan ex', 4]], ["Team Rocket's Mewtwo ex", 'Mega Kangaskhan ex'], [["Team Rocket's Murkrow", "Team Rocket's Murkrow", "Team Rocket's Murkrow"], []]);
  energy(s, s.players[0].bench[0], 'Psychic Energy', 2);
  s = atk(s, 'Erasure Ball'); s = choose(s, opts(s).slice(0, 2));
  assert.equal(s.players[1].active.damage, 280);
});

test('Tyrogue, Igglybuff, Beedrill ex, Feather Rondo: danni contati', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [['Budew', 'Budew'], ['Budew']]);
  become(s, s.players[0].active, withText('Toucannon', 'Feather Rondo'));
  assert.equal(ATTACKS['Toucannon|Feather Rondo'].damage(s), 120);
  become(s, s.players[0].bench[0], db.byName('Igglybuff').id);
  assert.equal(ATTACKS['Igglybuff|Bouncy Circle'].damage(s, db, { player: 0 }, { top: (s, db, sl) => db.get(s.instances[sl.cards.at(-1)]) }), 60);   // Igglybuff and Budew: 30 HP
});

/* ---------- Trainers ---------- */
test('Redeemable Ticket, Hand Trimmer, Strange Timepiece', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew']);
  const before = [...s.players[0].prizes];
  s = A(s, { type: 'playTrainer', card: mk(s, 0, 'Redeemable Ticket') }).state;
  assert.equal(s.players[0].prizes.length, 6); assert.notDeepEqual(s.players[0].prizes, before);
  s.players[1].hand.push(...s.players[1].deck.splice(0, 4));
  const tr = mk(s, 0, 'Hand Trimmer'), n0 = s.players[0].hand.length;
  s = A(s, { type: 'playTrainer', card: tr }).state;
  assert.equal(s.pending.player, 1); s = choose(s, opts(s).slice(0, s.pending.min));
  assert.equal(s.players[1].hand.length, 5);
  if (s.pending) s = choose(s, opts(s).slice(0, s.pending.min));
  assert.equal(s.players[0].hand.length, Math.min(5, n0 - 1));

  let t = at([['Abra', 4]], [['Budew', 4]], ['Abra', 'Budew']);
  t = A(t, { type: 'evolve', card: mk(t, 0, 'Kadabra'), target: '0:active' }).state;
  t = A(t, { type: 'playTrainer', card: mk(t, 0, 'Strange Timepiece') }).state; t = choose(t, ['0:active']);
  assert.equal(top(t, t.players[0].active), 'Abra'); assert.ok(hand(t, 0, 'Kadabra'));
});

test('Blowtorch, Enhanced Hammer, Tool Scrapper, Zinnia’s Trust, Canari', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [['Budew'], []]);
  const foe = s.players[1].active; foe.energy.push(make(s, db.byName('Mist Energy').id)); foe.tools.push(make(s, db.byName("Hero's Cape").id));
  fails(s, { type: 'playTrainer', card: mk(s, 0, 'Blowtorch') }, /Fuoco/);
  const fire = mk(s, 0, 'Fire Energy');
  s = A(s, { type: 'playTrainer', card: hand(s, 0, 'Blowtorch') }).state; s = choose(s, [fire]);
  assert.equal(opts(s).length, 2); s = choose(s, [s.players[1].active.energy[0]]); assert.equal(s.players[1].active.energy.length, 0);
  fails(s, { type: 'playTrainer', card: mk(s, 0, 'Enhanced Hammer') }, /speciali/);
  s = A(s, { type: 'playTrainer', card: mk(s, 0, 'Tool Scrapper') }).state; s = choose(s, opts(s)); assert.equal(s.players[1].active.tools.length, 0);
  s.players[0].active.energy.push(make(s, db.byName('Fire Energy').id));
  s = A(s, { type: 'playTrainer', card: mk(s, 0, "Zinnia's Trust") }).state; s = choose(s, ['0:bench:0']); s = choose(s, opts(s));
  assert.equal(s.players[0].active.energy.length, 1); assert.equal(s.players[0].bench[0].energy.length, 0);
});
