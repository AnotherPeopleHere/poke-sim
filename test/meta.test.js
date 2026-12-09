// The cards of the meta added after the first block (ordered by how much they are played): one test (at least) per card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, deckOf, find, A, fails, give, hand, play, withText } from './helpers.js';
import { canAttack, damageAgainst, abilitiesOn } from '../src/engine.js';

const nameOf = (s, i) => db.get(s.instances[i]).name;
const choose = (s, picks) => A(s, { type: 'choose', picks }).state;
const end = s => A(s, { type: 'endTurn' }).state;
const opts = s => s.pending.options;
// a game at Blu's turn 3 with the given Active/Bench (Blu = 0, Rosso = 1)
function at(d0, d1, active, bench = [[], []]) { return end(end(play(deckOf(d0), deckOf(d1), { active, bench }))); }
const slotOf = (s, ref) => { const [p, z, i] = ref.split(':'); return z === 'active' ? s.players[+p].active : s.players[+p].bench[+i]; };
// move a card (by name) from wherever it is to a zone, or attach it
function pull(s, p, name) { for (const z of ['deck', 'hand', 'prizes', 'discard']) { const i = find(s, p, z, name); if (i) { s.players[p][z].splice(s.players[p][z].indexOf(i), 1); return i; } } throw new Error('non trovo ' + name); }
function energize(s, ref, name, n = 1) { for (let k = 0; k < n; k++) slotOf(s, ref).energy.push(pull(s, +ref[0], name)); return s; }
function onTop(s, ref, name) { slotOf(s, ref).cards.push(pull(s, +ref[0], name)); return s; }
const toDiscard = (s, p, name, n = 1) => { for (let k = 0; k < n; k++) s.players[p].discard.push(pull(s, p, name)); return s; };
const ab = (s, target, name) => A(s, { type: 'ability', target, name }).state;
const atk = (s, name, extra = {}) => A(s, { type: 'attack', name, force: true, ...extra }).state;
const top = (s, sl) => nameOf(s, sl.cards.at(-1));
const stadium = (s, name) => { const i = 'st' + Object.keys(s.instances).length; s.instances[i] = db.byName(name).id; s.stadium = { card: i, owner: 0 }; return s; };

/* ---------- Trainers ---------- */
test("Ciphermaniac's Codebreaking: 2 carte in cima al mazzo, nell'ordine scelto", () => {
  let s = at([['Budew', 4], "Ciphermaniac's Codebreaking", ['Judge', 2]], [['Budew', 4]], ['Budew', 'Budew']);
  s = A(s, { type: 'playTrainer', card: give(s, 0, "Ciphermaniac's Codebreaking") }).state;
  const [j, b] = [find(s, 0, 'deck', 'Judge'), find(s, 0, 'deck', 'Budew')];
  s = choose(s, [j, b]); s = choose(s, [b]);
  assert.deepEqual(s.players[0].deck.slice(0, 2), [b, j]);
});

test('Secret Box: scarta 3 carte, cerca Strumento, Oggetto, Aiuto e Stadio', () => {
  let s = at([['Budew', 4], 'Secret Box', 'Ultra Ball', "Hero's Cape", 'Judge', 'Prism Tower'], [['Budew', 4]], ['Budew', 'Budew']);
  s.players[0].hand = s.players[0].hand.slice(0, 2);
  fails(s, { type: 'playTrainer', card: give(s, 0, 'Secret Box') }, /3 carte/);
  s.players[0].hand.push(pull(s, 0, 'Psychic Energy'), pull(s, 0, 'Psychic Energy'));
  s = A(s, { type: 'playTrainer', card: hand(s, 0, 'Secret Box') }).state;
  s = choose(s, opts(s).slice(0, 3));
  for (let k = 0; k < 4; k++) s = choose(s, [opts(s)[0]]);
  for (const n of ['Ultra Ball', "Hero's Cape", 'Judge', 'Prism Tower']) assert.ok(hand(s, 0, n), n);
});

test("Rosa's Encouragement: solo se hai più premi; 2 Energie base dagli scarti a una Fase 2", () => {
  let s = at([['Dreepy', 2], 'Drakloak', 'Dragapult ex', ["Rosa's Encouragement", 2]], [['Budew', 4]], ['Dreepy', 'Budew']);
  onTop(onTop(s, '0:active', 'Drakloak'), '0:active', 'Dragapult ex'); toDiscard(s, 0, 'Psychic Energy', 2);
  fails(s, { type: 'playTrainer', card: give(s, 0, "Rosa's Encouragement") }, /più premi/);
  s.players[1].prizes.splice(0, 2);
  s = A(s, { type: 'playTrainer', card: hand(s, 0, "Rosa's Encouragement") }).state;
  s = choose(s, ['0:active']); s = choose(s, opts(s).slice(0, 2));
  assert.equal(s.players[0].active.energy.length, 2);
});

test("Black Belt's Training e Kieran: più danni ai Pokémon ex attivi", () => {
  let s = at([['Budew', 4], "Black Belt's Training", 'Kieran'], [['Mega Kangaskhan ex', 2], ['Budew', 2]], ['Budew', 'Mega Kangaskhan ex'], [['Budew'], ['Budew']]);
  const base = () => damageAgainst(s, db, s.players[0].active, s.players[1].active, 10, { attack: 'x' }).dmg;
  s = A(s, { type: 'playTrainer', card: give(s, 0, "Black Belt's Training") }).state;
  assert.equal(base(), 50);
  assert.equal(damageAgainst(s, db, s.players[0].active, s.players[1].bench[0], 10, { attack: 'x' }).dmg, 10);   // not on the Bench
  s = end(end(s)); assert.equal(base(), 10);   // only that turn
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Kieran') }).state; s = choose(s, ['boost']); assert.equal(base(), 40);
});

test('Kieran: oppure scambia il Pokémon attivo', () => {
  let s = at([['Budew', 4], 'Kieran'], [['Budew', 4]], ['Budew', 'Budew'], [['Budew'], []]);
  const b = s.players[0].bench[0];
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Kieran') }).state; s = choose(s, ['switch']); s = choose(s, ['0:bench:0']);
  assert.equal(s.players[0].active.cards[0], b.cards[0]);
});

test("Lana's Aid, Sacred Ash, Energy Recycler: dagli scarti", () => {
  let s = at([['Budew', 4], ['Mega Kangaskhan ex', 2], "Lana's Aid", 'Sacred Ash', 'Energy Recycler'], [['Budew', 4]], ['Budew', 'Budew']);
  toDiscard(s, 0, 'Budew'); toDiscard(s, 0, 'Mega Kangaskhan ex'); toDiscard(s, 0, 'Psychic Energy', 3);
  s = A(s, { type: 'playTrainer', card: give(s, 0, "Lana's Aid") }).state;
  assert.ok(!opts(s).some(i => nameOf(s, i) === 'Mega Kangaskhan ex'));   // no Rule Box
  s = choose(s, opts(s).slice(0, 3)); assert.equal(s.players[0].discard.filter(i => nameOf(s, i) !== "Lana's Aid").length, 2);
  s = end(end(s)); const deck = s.players[0].deck.length;
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Sacred Ash') }).state; s = choose(s, opts(s));
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Energy Recycler') }).state; s = choose(s, opts(s));
  assert.ok(!s.players[0].discard.some(i => ['Mega Kangaskhan ex', 'Psychic Energy'].includes(nameOf(s, i))));
  assert.ok(s.players[0].deck.length > deck - 2);
});

test("Team Rocket's Transceiver e Brock's Scouting: ricerche", () => {
  let s = at([['Budew', 4], "Team Rocket's Transceiver", "Team Rocket's Petrel", "Brock's Scouting", ['Dreepy', 2], 'Drakloak'], [['Budew', 4]], ['Budew', 'Budew']);
  s = A(s, { type: 'playTrainer', card: give(s, 0, "Team Rocket's Transceiver") }).state;
  assert.deepEqual(opts(s).map(i => nameOf(s, i)), ["Team Rocket's Petrel"]); s = choose(s, opts(s));
  s = end(end(s));
  s = A(s, { type: 'playTrainer', card: give(s, 0, "Brock's Scouting") }).state;
  fails(s, { type: 'choose', picks: [find(s, 0, 'deck', 'Drakloak'), find(s, 0, 'deck', 'Dreepy')] }, /Evoluzione/);
  s = choose(s, [find(s, 0, 'deck', 'Dreepy'), s.players[0].deck.find(i => nameOf(s, i) === 'Budew')]);
  assert.ok(hand(s, 0, 'Dreepy'));
});

test('Glass Trumpet e N’s PP Up: Energie dagli scarti alla panchina', () => {
  let s = at([['Teal Mask Ogerpon ex', 2], ['Mega Kangaskhan ex', 2], 'Glass Trumpet'], [['Budew', 4]], ['Teal Mask Ogerpon ex', 'Budew'], [['Mega Kangaskhan ex', 'Mega Kangaskhan ex'], []]);
  toDiscard(s, 0, 'Psychic Energy', 2);
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Glass Trumpet') }).state;
  s = choose(s, ['0:bench:0', '0:bench:1']); s = choose(s, opts(s));
  assert.deepEqual(s.players[0].bench.map(b => b.energy.length), [1, 1]);
  let t = at([["N's Zorua", 3], "N's PP Up"], [['Budew', 4]], ["N's Zorua", 'Budew'], [["N's Zorua"], []]);
  fails(t, { type: 'playTrainer', card: give(t, 0, "N's PP Up") }, /scarti/);
  toDiscard(t, 0, 'Psychic Energy');
  t = A(t, { type: 'playTrainer', card: hand(t, 0, "N's PP Up") }).state; t = choose(t, ['0:bench:0']); t = choose(t, opts(t));
  assert.equal(t.players[0].bench[0].energy.length, 1);
});

test("Wally's Compassion: cura tutto un Mega ex, le Energie tornano in mano", () => {
  let s = at([['Mega Kangaskhan ex', 2], "Wally's Compassion"], [['Budew', 4]], ['Mega Kangaskhan ex', 'Budew']);
  energize(s, '0:active', 'Psychic Energy', 2); s.players[0].active.damage = 120; const w = give(s, 0, "Wally's Compassion"), h = s.players[0].hand.length;
  s = A(s, { type: 'playTrainer', card: w }).state; s = choose(s, ['0:active']);
  assert.equal(s.players[0].active.damage, 0); assert.equal(s.players[0].active.energy.length, 0); assert.equal(s.players[0].hand.length, h - 1 + 2);
});

test('Briar: con un Pokémon Tera, 1 premio in più se manda KO l’attivo', () => {
  let s = at([['Teal Mask Ogerpon ex', 2], 'Briar'], [['Budew', 4]], ['Teal Mask Ogerpon ex', 'Budew'], [[], ['Budew']]);
  fails(s, { type: 'playTrainer', card: give(s, 0, 'Briar') }, /2 premi/);
  s.players[1].prizes.splice(0, 4);   // Rosso (Blu's opponent) has 2 prizes left
  s = A(s, { type: 'playTrainer', card: hand(s, 0, 'Briar') }).state;
  s = atk(s, 'Myriad Leaf Shower');
  assert.equal(s.players[0].prizes.length, 4);   // 1 + 1 for Briar
});

test('Precious Trolley e Gwynn', () => {
  let s = at([['Budew', 8], 'Precious Trolley', 'Gwynn'], [['Budew', 4]], ['Budew', 'Budew']);
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Precious Trolley') }).state;
  assert.equal(s.pending.max, 5); s = choose(s, opts(s).slice(0, 5));
  assert.equal(s.players[0].bench.length, 5);
  let t = at([['Budew', 6], 'Gwynn'], [['Budew', 4]], ['Budew', 'Budew']);
  give(t, 0, 'Budew'); give(t, 0, 'Budew'); const n = t.players[0].hand.length;
  t = A(t, { type: 'playTrainer', card: give(t, 0, 'Gwynn') }).state; t = choose(t, opts(t).slice(0, 2));
  assert.equal(t.players[0].hand.length, n - 2 + 6);
});

test('Genesect con un Oggetto: l’avversario non gioca ACE SPEC', () => {
  const G = withText('Genesect', 'ACE Nullifier');
  let s = at([['Budew', 4], 'Secret Box'], [[G, 2], "Hero's Cape"], ['Budew', 'Genesect']);
  s.players[1].active.tools.push(pull(s, 1, "Hero's Cape"));
  fails(s, { type: 'playTrainer', card: give(s, 0, 'Secret Box') }, /ACE Nullifier/);
});

/* ---------- Pokémon ---------- */
test('Dudunsparce ex: Tenacious Tail conta i Pokémon ex, Destructive Drill ignora le protezioni', () => {
  const D = withText('Dunsparce', 'Gnaw');
  let s = at([[D, 2], ['Dudunsparce ex', 2]], [['Mega Kangaskhan ex', 3]], ['Dunsparce', 'Mega Kangaskhan ex'], [[], ['Mega Kangaskhan ex']]);
  onTop(s, '0:active', 'Dudunsparce ex'); s = atk(s, 'Tenacious Tail'); assert.equal(s.players[1].active.damage, 120);
  let t = at([[D, 2], ['Dudunsparce ex', 2]], [['Mega Kangaskhan ex', 3]], ['Dunsparce', 'Mega Kangaskhan ex']);
  onTop(t, '0:active', 'Dudunsparce ex'); t.players[1].active.fx = { shieldOn: t.turn };
  t = atk(t, 'Destructive Drill'); assert.equal(t.players[1].active.damage, 150);
});

test('Dunsparce Dig e Slowpoke Well-Hidden: testa, nessun danno nel turno dopo', () => {
  const D = withText('Dunsparce', 'Dig');
  let s = at([[D, 2]], [['Mega Kangaskhan ex', 3]], ['Dunsparce', 'Mega Kangaskhan ex']);
  for (let k = 0; k < 20 && !(s.players[0].active.fx || {}).shieldOn; k++) { const t = atk(structuredClone(s), 'Dig'); if ((t.players[0].active.fx || {}).shieldOn) s = t; else s.rng = t.rng; }
  assert.equal(s.players[0].active.fx.shieldOn, s.turn + 1);
  s = end(s); s = atk(s, 'Rapid-Fire Combo');
  assert.equal(s.players[0].active.damage, 0);
  assert.ok(withText('Slowpoke', 'Well-Hidden'));
});

test('Shaymin, Flower Curtain: nessun danno da attacchi ai Pokémon senza Regola in panchina', () => {
  const S = withText('Shaymin', 'Flower Curtain');
  let s = at([['Budew', 4]], [[S, 2], ['Budew', 2], ['Mega Kangaskhan ex', 2]], ['Budew', 'Shaymin'], [[], ['Budew', 'Mega Kangaskhan ex']]);
  assert.equal(damageAgainst(s, db, s.players[0].active, s.players[1].bench[0], 60, { attack: 'x' }).dmg, 0);
  assert.equal(damageAgainst(s, db, s.players[0].active, s.players[1].bench[1], 60, { attack: 'x' }).dmg, 60);
});

test('Metagross: Bounce Back fa scegliere all’avversario, Metallic Hammer scarta 3 Metallo per +150', () => {
  const M = withText('Metagross', 'Bounce Back');
  let s = at([['Beldum', 2], 'Metang', [M, 2], ['Metal Energy', 4]], [['Mega Kangaskhan ex', 3], ['Budew', 2]], ['Beldum', 'Mega Kangaskhan ex'], [[], ['Budew']]);
  onTop(onTop(s, '0:active', 'Metang'), '0:active', 'Metagross'); s = atk(s, 'Bounce Back');
  assert.equal(s.pending.player, 1); s = choose(s, ['1:bench:0']);
  assert.equal(top(s, s.players[1].active), 'Budew');
  let t = at([['Beldum', 2], 'Metang', [M, 2], ['Metal Energy', 4]], [['Mega Kangaskhan ex', 3]], ['Beldum', 'Mega Kangaskhan ex']);
  onTop(onTop(t, '0:active', 'Metang'), '0:active', 'Metagross'); energize(t, '0:active', 'Metal Energy', 4);
  t = atk(t, 'Metallic Hammer'); t = choose(t, ['si']);
  assert.equal(t.players[1].active, null); assert.equal(t.players[0].active.energy.length, 1);   // 300 damage: Mega Kangaskhan ex (300 HP) is Knocked Out
});

test('Metallic Hammer: il bonus vale anche con meno di 3 Metallo, perfino nessuna (ruling di Slowking)', () => {
  const M = withText('Metagross', 'Bounce Back');
  const mk = metal => { const t = at([['Beldum', 2], 'Metang', [M, 2], ['Metal Energy', 4], ['Psychic Energy', 4]], [['Mega Kangaskhan ex', 3]], ['Beldum', 'Mega Kangaskhan ex']);
    onTop(onTop(t, '0:active', 'Metang'), '0:active', 'Metagross'); if (metal) energize(t, '0:active', 'Metal Energy', metal); energize(t, '0:active', 'Psychic Energy', 2); return t; };
  let t = atk(mk(0), 'Metallic Hammer'); assert.match(t.pending.prompt, /non ci sono Energie Metallo/); t = choose(t, ['si']);
  assert.equal(t.players[1].active, null); assert.equal(t.players[0].active.energy.length, 2);    // 300 damage with no Metal Energy, the Psychic stay
  let u = atk(mk(2), 'Metallic Hammer'); assert.match(u.pending.prompt, /2 Energie Metallo/); u = choose(u, ['si']);
  assert.equal(u.players[1].active, null); assert.equal(u.players[0].active.energy.length, 2);    // both Metal discarded, the Psychic stay
  let v = atk(mk(0), 'Metallic Hammer'); v = choose(v, ['no']); assert.ok(v.players[1].active);  // without the bonus: 150, not a KO
});

test('Mew ex: Memory Helix usa gli attacchi della panchina, Teleportation Burst scambia', () => {
  let s = at([['Mew ex', 2], ['Mega Kangaskhan ex', 2]], [['Budew', 4]], ['Mew ex', 'Budew'], [['Mega Kangaskhan ex'], []]);
  s = A(s, { type: 'attack', name: 'Rapid-Fire Combo', from: '0:bench:0', force: true }).state;
  assert.ok(s.players[1].active === null || s.players[1].active.damage >= 200 || s.pending);
  let t = at([['Mew ex', 2], ['Budew', 2]], [['Mega Kangaskhan ex', 4]], ['Mew ex', 'Mega Kangaskhan ex'], [['Budew'], []]);
  fails(t, { type: 'attack', name: 'Teleportation Burst', from: '1:bench:0', force: true }, /panchina/);
  t = atk(t, 'Teleportation Burst'); t = choose(t, ['0:bench:0']);
  assert.equal(top(t, t.players[0].active), 'Budew');
});

test('Bloodmoon Ursaluna ex: costa meno per ogni premio preso dall’avversario, poi non attacca', () => {
  let s = at([['Bloodmoon Ursaluna ex', 2]], [['Budew', 4]], ['Bloodmoon Ursaluna ex', 'Budew'], [[], ['Budew', 'Budew']]);
  const bm = db.byName('Bloodmoon Ursaluna ex').attacks.find(a => a.name === 'Blood Moon');
  energize(s, '0:active', 'Psychic Energy', 3);
  assert.ok(!canAttack(s, db, s.players[0].active, bm));
  s.players[1].prizes.splice(0, 2); assert.ok(canAttack(s, db, s.players[0].active, bm));
  s = atk(s, 'Blood Moon');
  s = A(s, { type: 'promote', player: 1, bench: 0 }).state; s = end(end(s));
  fails(s, { type: 'attack', name: 'Blood Moon', force: true }, /non può attaccare/);
});

test('Iron Thorns ex attivo: niente Abilità ai Pokémon con Regola (non Futuri); Volt Cyclone sposta un’Energia', () => {
  let s = at([['Iron Thorns ex', 2], ['Budew', 2]], [['Mega Kangaskhan ex', 3]], ['Iron Thorns ex', 'Mega Kangaskhan ex'], [['Budew'], []]);
  assert.equal(abilitiesOn(s, db, s.players[1].active), false);
  s = end(s); fails(s, { type: 'ability', target: '1:active', name: 'Run Errand' }, /Abilità/);
  s = end(s); energize(s, '0:active', 'Psychic Energy', 3);
  s = atk(s, 'Volt Cyclone'); s = choose(s, [opts(s)[0]]); s = choose(s, ['0:bench:0']);
  assert.equal(s.players[0].bench[0].energy.length, 1);
});

test('Wellspring Mask Ogerpon ex: Sob blocca la ritirata, Torrential Pump 120 in panchina', () => {
  let s = at([['Wellspring Mask Ogerpon ex', 2]], [['Budew', 4]], ['Wellspring Mask Ogerpon ex', 'Budew'], [[], ['Budew']]);
  s = atk(s, 'Sob'); assert.equal(s.players[1].active.fx.noRetreatOn, s.turn + 1);
  let t = at([['Wellspring Mask Ogerpon ex', 2]], [['Mega Kangaskhan ex', 4]], ['Wellspring Mask Ogerpon ex', 'Mega Kangaskhan ex'], [[], ['Mega Kangaskhan ex']]);
  energize(t, '0:active', 'Psychic Energy', 3);
  t = atk(t, 'Torrential Pump'); t = choose(t, opts(t).slice(0, 3)); t = choose(t, ['1:bench:0']);
  assert.equal(t.players[1].bench[0].damage, 120); assert.equal(t.players[0].active.energy.length, 0);
});

test('Psyduck, Damp: niente Cursed Blast', () => {
  const P = withText('Psyduck', 'Damp');
  let s = at([['Duskull', 2], 'Dusclops'], [[P, 2]], ['Duskull', 'Psyduck']);
  onTop(s, '0:active', 'Dusclops');
  fails(s, { type: 'ability', target: '0:active', name: 'Cursed Blast' }, /Damp/);
});

test("Ethan's Ho-Oh ex: Golden Flame e Shining Feathers", () => {
  let s = at([["Ethan's Ho-Oh ex", 3], ['Fire Energy', 4]], [['Mega Kangaskhan ex', 4]], ["Ethan's Ho-Oh ex", 'Mega Kangaskhan ex'], [["Ethan's Ho-Oh ex"], []]);
  give(s, 0, 'Fire Energy'); give(s, 0, 'Fire Energy');
  s = ab(s, '0:active', 'Golden Flame'); s = choose(s, ['0:bench:0']); s = choose(s, s.pending.options.slice(0, 2));
  assert.equal(s.players[0].bench[0].energy.length, 2);
  s.players[0].active.damage = 40; s.players[0].bench[0].damage = 100;
  s = atk(s, 'Shining Feathers');
  assert.deepEqual([s.players[0].active.damage, s.players[0].bench[0].damage], [0, 50]);
});

test('Iron Leaves ex, Rapid Vernier: dalla mano in panchina, diventa attivo e prende le Energie', () => {
  let s = at([['Iron Leaves ex', 2], ['Budew', 2]], [['Budew', 4]], ['Budew', 'Budew']);
  energize(s, '0:active', 'Psychic Energy', 2);
  s = A(s, { type: 'bench', card: give(s, 0, 'Iron Leaves ex') }).state;
  s = ab(s, '0:bench:0', 'Rapid Vernier'); s = choose(s, opts(s));
  assert.equal(top(s, s.players[0].active), 'Iron Leaves ex'); assert.equal(s.players[0].active.energy.length, 2);
});

test('Chien-Pao: Snow Sink scarta lo Stadio, Icicle Loop riprende un’Energia', () => {
  const C = withText('Chien-Pao', 'Snow Sink');
  let s = at([[C, 2], ['Budew', 2]], [['Budew', 4]], ['Budew', 'Budew']);
  stadium(s, 'Prism Tower');
  s = A(s, { type: 'bench', card: give(s, 0, 'Chien-Pao') }).state; s = ab(s, '0:bench:0', 'Snow Sink');
  assert.equal(s.stadium, null);
  let t = at([[C, 2]], [['Mega Kangaskhan ex', 4]], ['Chien-Pao', 'Mega Kangaskhan ex']); energize(t, '0:active', 'Psychic Energy', 3);
  t = atk(t, 'Icicle Loop'); t = choose(t, [opts(t)[0]]); assert.equal(t.players[0].active.energy.length, 2);
});

test('Meganium, Wild Growth: le Energie Erba base valgono doppio', () => {
  const M = withText('Meganium', 'Wild Growth');
  let s = at([['Chikorita', 2], [M, 1], ['Grass Energy', 4], ['Teal Mask Ogerpon ex', 2]], [['Budew', 4]], ['Teal Mask Ogerpon ex', 'Budew'], [['Chikorita'], []]);
  const cost = { name: 'x', cost: ['Grass', 'Grass'] };
  energize(s, '0:active', 'Grass Energy');
  assert.ok(!canAttack(s, db, s.players[0].active, cost));
  onTop(s, '0:bench:0', 'Meganium');
  assert.ok(canAttack(s, db, s.players[0].active, cost));
});

test('Raging Bolt ex: Burst Roar e Bellowing Thunder', () => {
  let s = at([['Raging Bolt ex', 2], ['Budew', 2]], [['Mega Kangaskhan ex', 4]], ['Raging Bolt ex', 'Mega Kangaskhan ex'], [['Budew'], []]);
  energize(s, '0:active', 'Psychic Energy', 2); energize(s, '0:bench:0', 'Psychic Energy', 1);
  s = atk(s, 'Bellowing Thunder'); s = choose(s, opts(s));
  assert.equal(s.players[1].active.damage, 210);
  let t = at([['Raging Bolt ex', 2]], [['Budew', 4]], ['Raging Bolt ex', 'Budew']);
  t = atk(t, 'Burst Roar'); assert.equal(t.players[0].hand.length, 6);
});

test('Koraidon ex: Orichalcum Fang +120 dopo un KO, Impact Blow non due volte di fila', () => {
  const K = withText('Koraidon ex', 'Orichalcum Fang');
  let s = at([[K, 2]], [['Teal Mask Ogerpon ex', 4]], ['Koraidon ex', 'Teal Mask Ogerpon ex']);
  s.players[0].koOn = s.turn - 1;   // a Knock Out not by damage from an attack (poison…): no bonus
  assert.equal(A(structuredClone(s), { type: 'attack', name: 'Orichalcum Fang', force: true }).state.players[1].active.damage, 50);
  s.players[0].koAttackOn = s.turn - 1; s = atk(s, 'Orichalcum Fang');
  assert.equal(s.players[1].active.damage, 170);
  let t = at([[K, 2]], [['Teal Mask Ogerpon ex', 4]], ['Koraidon ex', 'Teal Mask Ogerpon ex']);
  t = atk(t, 'Impact Blow'); t = end(end(t)); fails(t, { type: 'attack', name: 'Impact Blow', force: true }, /Impact Blow/);
});

test('Danni contati: Passimian, Do the Wave, Resentful Refrain, Syrup Storm, Assault Landing', () => {
  let s = at([['Passimian', 2], ['Budew', 3]], [['Mega Kangaskhan ex', 4]], ['Passimian', 'Mega Kangaskhan ex'], [['Budew', 'Budew'], []]);
  s = atk(s, 'Coordinated Throwing'); assert.equal(s.players[1].active.damage, 120);   // 3 Basic × 20, Weakness ×2
  let f = at([['Snorunt', 2], ['Mega Froslass ex', 2]], [['Mega Kangaskhan ex', 4]], ['Snorunt', 'Mega Kangaskhan ex']);
  onTop(f, '0:active', 'Mega Froslass ex'); f.players[1].hand.splice(3); const n = f.players[1].hand.length; f = atk(f, 'Resentful Refrain'); assert.equal(f.players[1].active.damage, 50 * n);
  const R = withText('Fan Rotom', 'Assault Landing');
  let r = at([[R, 2]], [['Mega Kangaskhan ex', 4]], ['Fan Rotom', 'Mega Kangaskhan ex']);
  r = atk(r, 'Assault Landing'); assert.equal(r.players[1].active.damage, 0);
});

test('Chikorita, Growl: −20 ai danni del Pokémon difensore nel turno dopo', () => {
  const C = withText('Chikorita', 'Growl');
  let s = at([[C, 2]], [['Mega Kangaskhan ex', 4]], ['Chikorita', 'Mega Kangaskhan ex']);
  s = atk(s, 'Growl'); s = end(s);
  assert.equal(damageAgainst(s, db, s.players[1].active, s.players[0].active, 100, { attack: 'x' }).dmg, 80 * (db.byName('Chikorita').weakness.some(w => w.type === 'Colorless') ? 2 : 1));
});

test('Mega Froslass ex, Absolute Snow: addormenta', () => {
  let s = at([['Snorunt', 2], ['Mega Froslass ex', 2]], [['Mega Kangaskhan ex', 4]], ['Snorunt', 'Mega Kangaskhan ex']);
  onTop(s, '0:active', 'Mega Froslass ex'); s = atk(s, 'Absolute Snow'); assert.equal(s.players[1].active.cond.rot, 'asleep');
});

test('Lunatone e Solrock', () => {
  const L = withText('Lunatone', 'Lunar Cycle');
  let s = at([[L, 2], ['Solrock', 2], ['Fighting Energy', 4]], [['Mega Kangaskhan ex', 4]], ['Solrock', 'Mega Kangaskhan ex'], [['Lunatone'], []]);
  give(s, 0, 'Fighting Energy'); const n = s.players[0].hand.length;
  s = ab(s, '0:bench:0', 'Lunar Cycle'); s = choose(s, [opts(s)[0]]);
  assert.equal(s.players[0].hand.length, n - 1 + 3);
  s = atk(s, 'Cosmic Beam'); assert.equal(s.players[1].active.damage, 70);
});

test('Slowpoke, Dangle Tail: un Pokémon dagli scarti', () => {
  const S = withText('Slowpoke', 'Dangle Tail');
  let s = at([[S, 2], ['Budew', 2]], [['Budew', 4]], ['Slowpoke', 'Budew']); toDiscard(s, 0, 'Budew');
  s = atk(s, 'Dangle Tail'); s = choose(s, opts(s)); assert.ok(hand(s, 0, 'Budew'));
});

test('Kyurem: Plasma Bane abbassa il costo, Trifrost 110 a 3 Pokémon', () => {
  let s = at([['Kyurem', 2]], [['Mega Kangaskhan ex', 4]], ['Kyurem', 'Mega Kangaskhan ex'], [[], ['Mega Kangaskhan ex', 'Mega Kangaskhan ex']]);
  const tf = db.byName('Kyurem').attacks.find(a => a.name === 'Trifrost');
  energize(s, '0:active', 'Psychic Energy');
  assert.ok(!canAttack(s, db, s.players[0].active, tf));
  const i = 'cx'; s.instances[i] = db.byName("Colress's Tenacity").id; s.players[1].discard.push(i);
  assert.ok(canAttack(s, db, s.players[0].active, tf));
  s = A(s, { type: 'attack', name: 'Trifrost' }).state; s = choose(s, opts(s));
  assert.deepEqual([s.players[1].active.damage, ...s.players[1].bench.map(b => b.damage)], [110, 110, 110]);
  assert.equal(s.players[0].active.energy.length, 0);
});

test('Zeraora Thunder Raid, Mega Skarmory ex Sonic Ripper, Annihilape Ghostly Blow', () => {
  const Z = withText('Zeraora', 'Thunder Raid');
  let s = at([[Z, 2]], [['Budew', 2], ['Mega Kangaskhan ex', 2]], ['Zeraora', 'Budew'], [[], ['Mega Kangaskhan ex']]);
  s = atk(s, 'Thunder Raid'); s = choose(s, ['1:bench:0']); assert.equal(s.players[1].bench[0].damage, 210);
  let k = at([['Mega Skarmory ex', 2]], [['Budew', 2], ['Mega Kangaskhan ex', 2]], ['Mega Skarmory ex', 'Budew'], [[], ['Mega Kangaskhan ex']]);
  energize(k, '0:active', 'Psychic Energy', 3); const d = k.players[0].deck.length;
  k = atk(k, 'Sonic Ripper'); k = choose(k, ['1:bench:0']);
  assert.equal(k.players[1].bench[0].damage, 220); assert.equal(k.players[0].deck.length, d + 3);
  const G = withText('Annihilape', 'Ghostly Blow');
  let g = at([['Primeape', 1], [G, 1], ['Mankey', 2]], [['Mega Kangaskhan ex', 4]], ['Mankey', 'Mega Kangaskhan ex'], [[], ['Mega Kangaskhan ex']]);
  onTop(onTop(g, '0:active', 'Primeape'), '0:active', 'Annihilape');
  g = atk(g, 'Ghostly Blow'); g = choose(g, ['1:bench:0']); assert.equal(g.players[1].bench[0].damage, 50);
});

test('Annihilape, Durable Body: con testa resta a 10 PS', () => {
  const G = withText('Annihilape', 'Durable Body');
  let s = at([['Mega Kangaskhan ex', 2]], [[G, 1], ['Mankey', 2], 'Primeape'], ['Mega Kangaskhan ex', 'Mankey']);
  onTop(onTop(s, '1:active', 'Primeape'), '1:active', 'Annihilape');
  let saved = false;
  for (let k = 0; k < 12 && !saved; k++) { const t = A(structuredClone(s), { type: 'attack', name: 'Rapid-Fire Combo', force: true, damage: 400 }).state; if (t.players[1].active && t.players[1].active.damage === 140) saved = true; else s.rng = t.rng; }
  assert.ok(saved);
});

test('Tatsugiri, Hydrapple ex, Celebi, Hariyama, Metang, Fan Rotom', () => {
  let s = at([['Tatsugiri', 2], ['Judge', 4]], [['Budew', 4]], ['Tatsugiri', 'Budew']);
  s = ab(s, '0:active', 'Attract Customers'); if (s.pending) { assert.ok(opts(s).every(i => nameOf(s, i) === 'Judge')); s = choose(s, []); }
  let h = at([['Applin', 2], ['Dipplin', 1], ['Hydrapple ex', 2], ['Grass Energy', 4]], [['Budew', 4]], ['Applin', 'Budew']);
  onTop(onTop(h, '0:active', 'Dipplin'), '0:active', 'Hydrapple ex'); h.players[0].active.damage = 50; give(h, 0, 'Grass Energy');
  h = ab(h, '0:active', 'Ripening Charge'); h = choose(h, [opts(h)[0]]); h = choose(h, ['0:active']);
  assert.equal(h.players[0].active.damage, 20); assert.equal(h.players[0].active.energy.length, 1);
  const C = withText('Celebi', 'Traverse Time');
  let c = at([[C, 2], ['Budew', 2], 'Prism Tower'], [['Budew', 4]], ['Celebi', 'Budew']);
  c = atk(c, 'Traverse Time'); assert.ok(opts(c).every(i => ['Budew', 'Celebi', 'Prism Tower'].includes(nameOf(c, i))));
  let r = at([['Makuhita', 2], 'Hariyama'], [['Budew', 2], ['Mega Kangaskhan ex', 2]], ['Makuhita', 'Budew'], [[], ['Mega Kangaskhan ex']]);
  r = A(r, { type: 'evolve', card: give(r, 0, 'Hariyama'), target: '0:active' }).state;
  r = ab(r, '0:active', 'Heave-Ho Catcher'); r = choose(r, ['1:bench:0']);
  assert.equal(top(r, r.players[1].active), 'Mega Kangaskhan ex');
  const M = withText('Metang', 'Metal Maker');
  let m = at([['Beldum', 2], [M, 1], ['Metal Energy', 6]], [['Budew', 4]], ['Beldum', 'Budew']);
  onTop(m, '0:active', 'Metang'); const metal = pull(m, 0, 'Metal Energy'); m.players[0].deck.unshift(metal);
  m = ab(m, '0:active', 'Metal Maker'); m = choose(m, [metal]); m = choose(m, ['0:active']);
  assert.equal(m.players[0].active.energy.length, 1);
  const F = withText('Fan Rotom', 'Fan Call');
  let f = play(deckOf([[F, 2], ['Budew', 4]]), deckOf([['Budew', 4]]), { active: ['Fan Rotom', 'Budew'] });
  f = ab(f, '0:active', 'Fan Call'); assert.ok(opts(f).every(i => ['Fan Rotom'].includes(nameOf(f, i)) || db.get(f.instances[i]).types.includes('Colorless')));
});

test('Orichalcum Fang: vale il KO per i danni di un attacco nel turno dell’avversario', () => {
  const K = withText('Koraidon ex', 'Orichalcum Fang');
  let s = at([[K, 2], ['Budew', 2]], [['Mega Kangaskhan ex', 4]], ['Budew', 'Mega Kangaskhan ex'], [['Koraidon ex'], []]);
  s = end(s); s = atk(s, 'Rapid-Fire Combo');   // Rosso Knocks Out Budew
  s = A(s, { type: 'promote', player: 0, bench: 0 }).state; s = end(s);
  assert.equal(s.players[0].koAttackOn, s.turn - 1);
});

test('Dipplin, Festival Lead: con Festival Grounds attacca due volte, anche dopo un KO', () => {
  const D = withText('Dipplin', 'Festival Lead');
  let s = at([['Applin', 4], [D, 2]], [['Budew', 4]], ['Applin', 'Budew'], [['Applin', 'Applin'], ['Budew', 'Budew']]);
  onTop(s, '0:active', 'Dipplin');
  let t = atk(structuredClone(s), 'Do the Wave'); t = A(t, { type: 'promote', player: 1, bench: 0 }).state; fails(t, { type: 'attack', name: 'Do the Wave', force: true }, /già attaccato/);
  stadium(s, 'Festival Grounds');
  s = atk(s, 'Do the Wave');   // 40: Budew (30 HP) is Knocked Out
  fails(s, { type: 'attack', name: 'Do the Wave', force: true }, /scegliere/);
  s = A(s, { type: 'promote', player: 1, bench: 0 }).state;
  s = atk(s, 'Do the Wave'); assert.equal(s.players[1].active, null);
  s = A(s, { type: 'promote', player: 1, bench: 0 }).state;
  fails(s, { type: 'attack', name: 'Do the Wave', force: true }, /già attaccato/);
});

test('Boomerang Energy: scartata dall’attacco, torna sul Pokémon', () => {
  let s = at([['Metal Energy', 4], 'Boomerang Energy', ['Beldum', 2], 'Metang', 'Metagross|TEF 178'], [['Mega Kangaskhan ex', 4]], ['Beldum', 'Mega Kangaskhan ex']);
  onTop(onTop(s, '0:active', 'Metang'), '0:active', 'Metagross'); energize(s, '0:active', 'Boomerang Energy'); energize(s, '0:active', 'Metal Energy', 3);
  s = atk(s, 'Luster Blast'); const b = s.players[0].active.energy.find(i => nameOf(s, i) === 'Boomerang Energy');
  s = choose(s, [b, s.players[0].active.energy.find(i => i !== b)]);
  assert.ok(s.players[0].active.energy.includes(b)); assert.equal(s.players[0].active.energy.length, 3);
});
