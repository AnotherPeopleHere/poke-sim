// Abilities and attacks of pokemon.js, one test (at least) per card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, deckOf, find, A, fails, give, hand, play, withText } from './helpers.js';
import { retreatCost, damageAgainst } from '../src/engine.js';

const nameOf = (s, i) => db.get(s.instances[i]).name;
const choose = (s, picks) => A(s, { type: 'choose', picks }).state;
const opts = s => s.pending.options;
// a game at Blu's turn 3 with the given Active/Bench (Blu = 0, Rosso = 1)
function at(d0, d1, active, bench = [[], []]) { let s = play(deckOf(d0), deckOf(d1), { active, bench }); s = A(s, { type: 'endTurn' }).state; return A(s, { type: 'endTurn' }).state; }
// attach basic Energy (from the deck) to a Pokémon, without the once-per-turn rule
function energize(s, ref, name, n = 1) { const [p, z, i] = ref.split(':'), P = s.players[+p], sl = z === 'active' ? P.active : P.bench[+i];
  for (let k = 0; k < n; k++) { const z = ['deck', 'hand', 'prizes'].find(z => find(s, +p, z, name)); if (!z) throw new Error('niente ' + name); const e = find(s, +p, z, name); P[z].splice(P[z].indexOf(e), 1); sl.energy.push(e); } return s; }
const ab = (s, target, name) => A(s, { type: 'ability', target, name }).state;
const atk = (s, name, extra = {}) => A(s, { type: 'attack', name, force: true, ...extra }).state;
const top = (s, sl) => nameOf(s, sl.cards.at(-1));
// take a card from wherever it is (deck, hand, prizes) and put it on top of a Pokémon in play (an evolution for the test)
function onTop(s, ref, idOrName) { const [p, z, i] = ref.split(':'), P = s.players[+p], sl = z === 'active' ? P.active : P.bench[+i];
  const is = x => idOrName.includes('|') ? s.instances[x] === idOrName : nameOf(s, x) === idOrName;
  for (const zone of ['deck', 'hand', 'prizes']) { const x = P[zone].find(is); if (x) { P[zone].splice(P[zone].indexOf(x), 1); sl.cards.push(x); return s; } }
  throw new Error('non trovo ' + idOrName); }

test('Run Errand: solo dall’attivo, una volta per turno, pesca 2', () => {
  let s = at([['Mega Kangaskhan ex', 2]], [['Budew', 4]], ['Mega Kangaskhan ex', 'Budew'], [['Mega Kangaskhan ex'], []]);
  fails(s, { type: 'ability', target: '0:bench:0', name: 'Run Errand' }, /attivo/);
  const n = s.players[0].hand.length;
  s = ab(s, '0:active', 'Run Errand');
  assert.equal(s.players[0].hand.length, n + 2);
  fails(s, { type: 'ability', target: '0:active', name: 'Run Errand' }, /già usato/);
});

test('Flip the Script: solo dopo un KO nel turno dell’avversario', () => {
  let s = at([['Fezandipiti ex', 2]], [['Budew', 4]], ['Fezandipiti ex', 'Budew']);
  fails(s, { type: 'ability', target: '0:active', name: 'Flip the Script' }, /andato KO/);
  s.players[0].koOn = s.turn - 1; const n = s.players[0].hand.length;
  s = ab(s, '0:active', 'Flip the Script'); assert.equal(s.players[0].hand.length, n + 3);
});

test('Last-Ditch Catch: solo nel turno in cui Meowth ex entra in panchina dalla mano', () => {
  let s = at([['Meowth ex', 2], ['Budew', 2], ['Judge', 2]], [['Budew', 4]], ['Budew', 'Budew']);
  s = A(s, { type: 'bench', card: give(s, 0, 'Meowth ex') }).state;
  s = ab(s, '0:bench:0', 'Last-Ditch Catch');
  assert.ok(s.pending.options.every(i => nameOf(s, i) === 'Judge'));
  s = choose(s, [s.pending.options[0]]); assert.ok(hand(s, 0, 'Judge'));
  s = A(s, { type: 'endTurn' }).state; s = A(s, { type: 'endTurn' }).state;
  fails(s, { type: 'ability', target: '0:bench:0', name: 'Last-Ditch Catch' }, /dalla mano/);
});

test('Recon Directive: una delle prime 2 carte in mano, l’altra in fondo', () => {
  let s = at([['Dreepy', 2], ['Drakloak', 2]], [['Budew', 4]], ['Dreepy', 'Budew']);
  s = A(s, { type: 'evolve', card: give(s, 0, 'Drakloak'), target: '0:active' }).state;
  const [a, b] = s.players[0].deck.slice(0, 2);
  s = ab(s, '0:active', 'Recon Directive'); s = choose(s, [b]);
  assert.ok(s.players[0].hand.includes(b)); assert.equal(s.players[0].deck.at(-1), a);
  fails(s, { type: 'ability', target: '0:active', name: 'Recon Directive' }, /già usato/);
});

test('Adrena-Brain: con un’Energia Oscurità sposta fino a 3 segnalini su un Pokémon avversario', () => {
  let s = at([['Munkidori', 2], ['Darkness Energy', 2]], [['Budew', 4]], ['Munkidori', 'Budew']);
  s.players[0].active.damage = 40;
  fails(s, { type: 'ability', target: '0:active', name: 'Adrena-Brain' }, /Energia Oscurità/);
  s = energize(s, '0:active', 'Darkness Energy');
  s = ab(s, '0:active', 'Adrena-Brain'); s = choose(s, ['0:active']);
  assert.deepEqual(opts(s), ['1', '2', '3']); s = choose(s, ['2']); s = choose(s, ['1:active']);
  assert.equal(s.players[0].active.damage, 20); assert.equal(s.players[1].active.damage, 20);
}, { skip: false });

test('Run Away Draw: pesca 3 e Dudunsparce torna nel mazzo', () => {
  let s = at([['Dunsparce', 2], ['Dudunsparce', 2]], [['Budew', 4]], ['Dunsparce', 'Budew'], [['Dunsparce'], []]);
  s = A(s, { type: 'evolve', card: give(s, 0, 'Dudunsparce'), target: '0:bench:0' }).state;
  const n = s.players[0].hand.length, d = s.players[0].deck.length;
  s = ab(s, '0:bench:0', 'Run Away Draw');
  assert.equal(s.players[0].hand.length, n + 3); assert.equal(s.players[0].bench.length, 0); assert.equal(s.players[0].deck.length, d - 3 + 2);
});

test('Teal Dance: un’Energia Erba dalla mano su Ogerpon e una carta pescata', () => {
  let s = at([['Teal Mask Ogerpon ex', 2], ['Grass Energy', 4]], [['Budew', 4]], ['Teal Mask Ogerpon ex', 'Budew']);
  const g = give(s, 0, 'Grass Energy'), n = s.players[0].hand.length;
  s = ab(s, '0:active', 'Teal Dance'); s = choose(s, [g]);
  assert.deepEqual(s.players[0].active.energy, [g]); assert.equal(s.players[0].hand.length, n);
});

test('Cursed Blast: 13 segnalini (Dusknoir) o 5 (Dusclops) e il Pokémon va KO', () => {
  let s = at([['Duskull', 2], ['Dusclops', 2], ['Budew', 2]], [["Lillie's Clefairy ex", 4]], ['Budew', "Lillie's Clefairy ex"], [['Duskull'], []]);
  s = A(s, { type: 'evolve', card: give(s, 0, 'Dusclops'), target: '0:bench:0' }).state;
  s = ab(s, '0:bench:0', 'Cursed Blast'); s = choose(s, ['1:active']);
  assert.equal(s.players[1].active.damage, 50);
  assert.equal(s.players[0].bench.length, 0); assert.ok(find(s, 0, 'discard', 'Dusclops'));
  assert.equal(s.players[1].prizes.length, 5);
});

test('Trade e Subjugating Chains', () => {
  let s = at([["N's Zorua", 2], ["N's Zoroark ex", 2], ['Pecharunt ex', 1]], [['Budew', 4]], ['Pecharunt ex', 'Budew'], [["N's Zorua"], []]);
  s = A(s, { type: 'evolve', card: give(s, 0, "N's Zoroark ex"), target: '0:bench:0' }).state;
  const n = s.players[0].hand.length;
  s = ab(s, '0:bench:0', 'Trade'); s = choose(s, [s.pending.options[0]]);
  assert.equal(s.players[0].hand.length, n + 1);
  s = ab(s, '0:active', 'Subjugating Chains'); s = choose(s, ['0:bench:0']);
  assert.equal(top(s, s.players[0].active), "N's Zoroark ex"); assert.ok(s.players[0].active.cond.poisoned);
});

test('Psychic Draw: solo evolvendo dalla mano in questo turno', () => {
  const K = withText('Kadabra', 'Psychic Draw');
  let s = at([['Abra', 2], [K, 2]], [['Budew', 4]], ['Abra', 'Budew']);
  s = A(s, { type: 'evolve', card: s.players[0].hand.find(i => s.instances[i] === K) || give(s, 0, 'Kadabra'), target: '0:active' }).state;
  const n = s.players[0].hand.length; s = ab(s, '0:active', 'Psychic Draw'); assert.equal(s.players[0].hand.length, n + 2);
  s = A(s, { type: 'endTurn' }).state; s = A(s, { type: 'endTurn' }).state;
  fails(s, { type: 'ability', target: '0:active', name: 'Psychic Draw' }, /evolve/);
});

test('Excited Dive: Talonflame ex dalla mano in panchina se c’è un Mega ex Incolore', () => {
  let s = at([['Talonflame ex', 2], ['Mega Kangaskhan ex', 1], ['Budew', 2]], [['Budew', 4]], ['Budew', 'Budew']);
  const t = give(s, 0, 'Talonflame ex');
  fails(s, { type: 'ability', card: t, name: 'Excited Dive' }, /Mega ex Incolore/);
  s = A(s, { type: 'bench', card: give(s, 0, 'Mega Kangaskhan ex') }).state;
  s = A(s, { type: 'ability', card: hand(s, 0, 'Talonflame ex'), name: 'Excited Dive' }).state;
  assert.equal(top(s, s.players[0].bench[1]), 'Talonflame ex');
});

test('Abilità sempre attive: Skyliner (ritirata gratis), Fairy Zone (debolezza Psico), Sturdy', () => {
  let s = at([['Latias ex', 1], ['Budew', 3]], [['Dreepy', 4]], ['Budew', 'Dreepy'], [['Latias ex'], []]);
  assert.equal(retreatCost(s, db, s.players[0].active), 0);
  let t = at([["Lillie's Clefairy ex", 2]], [['Dreepy', 4]], ["Lillie's Clefairy ex", 'Dreepy']);
  assert.equal(damageAgainst(t, db, t.players[0].active, t.players[1].active, 30).dmg, 60);
  const CR = withText('Crustle', 'Sturdy');
  let u = at([['Budew', 4]], [[CR, 1], ['Dwebble', 3]], ['Budew', 'Dwebble']);
  u = onTop(u, '1:active', CR);
  u = atk(u, 'Itchy Pollen', { damage: 500 });
  assert.equal(u.players[1].active.damage, 140);
});

test('Rapid-Fire Combo, Myriad Leaf Shower, Full Moon Rondo, Storm Emerald, Irritated Outburst, Flail, Maximum Drilling', () => {
  let s = at([['Mega Kangaskhan ex', 2]], [["Lillie's Clefairy ex", 4]], ['Mega Kangaskhan ex', "Lillie's Clefairy ex"]);
  s = atk(s, 'Rapid-Fire Combo'); assert.ok(s.players[1].active === null || s.players[1].active.damage >= 190);
  let o = at([['Teal Mask Ogerpon ex', 2], ['Grass Energy', 4]], [['Mega Kangaskhan ex', 4]], ['Teal Mask Ogerpon ex', 'Mega Kangaskhan ex']);
  o = energize(o, '0:active', 'Grass Energy', 3); o = energize(o, '1:active', 'Psychic Energy', 1);
  o = atk(o, 'Myriad Leaf Shower'); assert.equal(o.players[1].active.damage, 30 + 30 * 4);
  let c = at([["Lillie's Clefairy ex", 2], ['Budew', 2]], [['Mega Kangaskhan ex', 4]], ["Lillie's Clefairy ex", 'Mega Kangaskhan ex'], [['Budew', 'Budew'], []]);
  c = atk(c, 'Full Moon Rondo'); assert.equal(c.players[1].active.damage, 60);
  let r = at([['Mega Rayquaza ex', 2], ['Fire Energy', 3], ['Lightning Energy', 3]], [['Mega Kangaskhan ex', 4]], ['Mega Rayquaza ex', 'Mega Kangaskhan ex']);
  r = energize(r, '0:active', 'Fire Energy', 2); r = energize(r, '0:active', 'Lightning Energy', 1);
  r = atk(r, 'Storm Emerald'); assert.equal(r.players[1].active.damage, 150);
  let p = at([['Pecharunt ex', 2]], [['Mega Kangaskhan ex', 4]], ['Pecharunt ex', 'Mega Kangaskhan ex']);
  p.players[1].prizes.splice(0, 2); p = atk(p, 'Irritated Outburst'); assert.equal(p.players[1].active.damage, 120);
  const DW = withText('Dwebble', 'Flail');
  let d = at([[DW, 2]], [['Mega Kangaskhan ex', 4]], [null, 'Mega Kangaskhan ex']);
  d.players[0].active.damage = 40; d = atk(d, 'Flail'); assert.equal(d.players[1].active.damage, 80);   // 40, ×2: Mega Kangaskhan ex is weak to Fighting
});

test('Tuck Tail: Meowth ex torna in mano e va scelto il nuovo attivo', () => {
  let s = at([['Meowth ex', 2], ['Budew', 2]], [['Mega Kangaskhan ex', 4]], ['Meowth ex', 'Mega Kangaskhan ex'], [['Budew'], []]);
  s = atk(s, 'Tuck Tail');
  assert.ok(hand(s, 0, 'Meowth ex')); assert.equal(s.players[0].active, null);
  assert.deepEqual(s.pending, { type: 'promote', players: [0] });
});

test('Cruel Arrow: 100 danni a un Pokémon a scelta, senza debolezza in panchina; Tera ex in panchina protetti', () => {
  let s = at([['Fezandipiti ex', 2]], [['Budew', 2], ['Dragapult ex', 1], ['Dreepy', 1]], ['Fezandipiti ex', 'Budew'], [[], ['Dreepy']]);
  s = atk(s, 'Cruel Arrow'); s = choose(s, ['1:bench:0']);
  assert.equal(s.players[1].bench[0], undefined);   // Dreepy 70 HP: Knocked Out
  let t = at([['Fezandipiti ex', 2]], [['Budew', 2], ['Dragapult ex', 1], ['Dreepy', 1]], ['Fezandipiti ex', 'Budew'], [[], ['Dreepy']]);
  t = onTop(t, '1:bench:0', 'Dragapult ex');
  t = atk(t, 'Cruel Arrow'); t = choose(t, ['1:bench:0']);
  assert.equal(t.players[1].bench[0].damage, 0);
});

test('Phantom Dive: 200 all’attivo e 6 segnalini distribuiti in panchina', () => {
  let s = at([['Dreepy', 2], ['Dragapult ex', 2]], [['Mega Kangaskhan ex', 2], ['Munkidori', 2]], ['Dreepy', 'Mega Kangaskhan ex'], [[], ['Munkidori', 'Munkidori']]);
  s = onTop(s, '0:active', 'Dragapult ex');
  s = atk(s, 'Phantom Dive');
  assert.equal(s.players[1].active.damage, 200);
  fails(s, { type: 'choose', picks: ['1:bench:0'] }, /tutti i 6/);
  s = choose(s, ['1:bench:0', '1:bench:0', '1:bench:0', '1:bench:0', '1:bench:1', '1:bench:1']);
  assert.equal(s.players[1].bench[0].damage, 40); assert.equal(s.players[1].bench[1].damage, 20);
});

test('effetti per il turno dopo: Eon Blade, Mega Brave, Itchy Pollen, Shadow Bind, Protect Charge, Meteor Mash', () => {
  let s = at([['Latias ex', 2]], [['Budew', 4], ['Ultra Ball', 2]], ['Latias ex', 'Budew'], [[], ['Budew']]);
  s = atk(s, 'Eon Blade'); s = A(s, { type: 'promote', player: 1, bench: 0 }).state; s = A(s, { type: 'endTurn' }).state; s = A(s, { type: 'endTurn' }).state;
  fails(s, { type: 'attack', name: 'Eon Blade', force: true }, /non può attaccare/);
  let b = at([['Budew', 4]], [['Budew', 4], ['Ultra Ball', 2], 'Air Balloon'], ['Budew', 'Budew'], [[], ['Budew']]);
  b = atk(b, 'Itchy Pollen'); b = A(b, { type: 'endTurn' }).state;
  fails(b, { type: 'playTrainer', card: give(b, 1, 'Ultra Ball') }, /Strumento/);
  // a Pokémon Tool is not an Item: Air Balloon still goes on (a note of the group)
  b = A(b, { type: 'playTrainer', card: give(b, 1, 'Air Balloon'), target: '1:active' }).state;
  assert.equal(b.players[1].active.tools.length, 1);
  let d = at([['Dusknoir', 1], ['Budew', 3]], [['Mega Kangaskhan ex', 2], ['Budew', 2]], ['Budew', 'Mega Kangaskhan ex'], [[], ['Budew']]);
  d = onTop(d, '0:active', 'Dusknoir');
  d = atk(d, 'Shadow Bind'); d = A(d, { type: 'endTurn' }).state;
  fails(d, { type: 'retreat', bench: 0, energies: [], free: true }, /non può ritirarsi/);
  let g = at([['Genesect ex', 2]], [['Mega Kangaskhan ex', 4]], ['Genesect ex', 'Mega Kangaskhan ex']);
  g = atk(g, 'Protect Charge'); g = A(g, { type: 'endTurn' }).state;
  assert.equal(damageAgainst(g, db, g.players[1].active, g.players[0].active, 100).dmg, 70);
  const MG = withText('Metagross', 'Meteor Mash');
  let m = at([[MG, 1], ['Budew', 3]], [['Mega Kangaskhan ex', 4]], ['Budew', 'Mega Kangaskhan ex']);
  m = onTop(m, '0:active', MG);
  m = atk(m, 'Meteor Mash'); m = A(m, { type: 'endTurn' }).state; m = A(m, { type: 'endTurn' }).state;
  m = atk(m, 'Meteor Mash'); assert.equal(m.players[1].active.damage, 60 + 120);
});

test('Undermine, Send Back (sceglie l’avversario), Mind Bend, Powerful Hand, Come and Get You, Aura Jab, Luster Blast', () => {
  let x = at([['Drilbur', 2], ['Mega Excadrill ex', 2]], [['Budew', 4]], ['Drilbur', 'Budew']);
  x = onTop(x, '0:active', 'Mega Excadrill ex');
  const dk = x.players[1].deck.length; x = atk(x, 'Undermine'); assert.equal(x.players[1].deck.length, dk - 2);
  const FL = withText('Fletchling', 'Send Back');
  let f = at([[FL, 2]], [['Budew', 2], ['Munkidori', 2]], [null, 'Budew'], [[], ['Munkidori']]);
  f = atk(f, 'Send Back'); assert.equal(f.pending.player, 1); f = choose(f, ['1:bench:0']);
  assert.equal(top(f, f.players[1].active), 'Munkidori');
  let k = at([['Munkidori', 2]], [['Mega Kangaskhan ex', 4]], ['Munkidori', 'Mega Kangaskhan ex']);
  k = atk(k, 'Mind Bend'); assert.equal(k.players[1].active.cond.rot, 'confused');
  const AL = withText('Alakazam', 'Powerful Hand');
  let a = at([[AL, 1], ['Budew', 3]], [['Mega Kangaskhan ex', 4]], ['Budew', 'Mega Kangaskhan ex']);
  a = onTop(a, '0:active', AL); const h = a.players[0].hand.length;
  a = atk(a, 'Powerful Hand'); assert.equal(a.players[1].active.damage, 20 * h);
  let u = at([['Duskull', 4]], [['Budew', 4]], ['Duskull', 'Budew']);
  for (const i of u.players[0].deck.filter(i => nameOf(u, i) === 'Duskull').slice(0, 2)) { u.players[0].deck.splice(u.players[0].deck.indexOf(i), 1); u.players[0].discard.push(i); }
  u = atk(u, 'Come and Get You'); u = choose(u, u.pending.options);
  assert.equal(u.players[0].bench.length, 2);
  let l = at([['Mega Lucario ex', 1], ['Riolu', 2], ['Fighting Energy', 4]], [['Budew', 4]], ['Riolu', 'Budew'], [['Riolu'], []]);
  l = onTop(l, '0:active', 'Mega Lucario ex');
  for (const i of l.players[0].deck.filter(i => nameOf(l, i) === 'Fighting Energy').slice(0, 2)) { l.players[0].deck.splice(l.players[0].deck.indexOf(i), 1); l.players[0].discard.push(i); }
  l = atk(l, 'Aura Jab'); l = choose(l, l.pending.options); l = choose(l, ['0:bench:0']); l = choose(l, ['0:bench:0']);
  assert.equal(l.players[0].bench[0].energy.length, 2);
  const MG2 = withText('Metagross', 'Luster Blast');
  let m = at([[MG2, 1], ['Budew', 3]], [['Mega Kangaskhan ex', 4]], ['Budew', 'Mega Kangaskhan ex']);
  m = onTop(m, '0:active', MG2); m = energize(m, '0:active', 'Psychic Energy', 3);
  m = atk(m, 'Luster Blast'); m = choose(m, m.pending.options.slice(0, 2));
  assert.equal(m.players[0].active.energy.length, 1);
});

test('Night Joker: usa l’attacco di un Pokémon di N in panchina, con i suoi effetti su Zoroark', () => {
  let s = at([["N's Zorua", 2], ["N's Zoroark ex", 1], ["N's Zekrom", 1], ['Budew', 2]], [['Mega Kangaskhan ex', 2], ['Budew', 2]], ["N's Zorua", 'Mega Kangaskhan ex'], [["N's Zekrom", 'Budew'], ['Budew']]);
  s = onTop(s, '0:active', "N's Zoroark ex");
  s = atk(s, 'Night Joker');
  assert.deepEqual(s.pending.options, ['0:bench:0']);            // only the N's Pokémon
  s = choose(s, ['0:bench:0']);
  assert.deepEqual(s.pending.options, ['Shred', 'Rampaging Thunder']);
  s = choose(s, ['Rampaging Thunder']);
  assert.equal(s.players[1].active.damage, 250);
  assert.equal(s.players[0].active.fx.noAttackOn, s.turn + 2);  // “this Pokémon can't use attacks”: Zoroark
});

test('Seek Inspiration: scarta la prima carta; se è un Pokémon senza Regola ne usa un attacco (con gli effetti)', () => {
  const setTop = (s, name) => { const P = s.players[0], i = P.deck.find(x => nameOf(s, x) === name); P.deck.splice(P.deck.indexOf(i), 1); P.deck.unshift(i); };
  const SK = withText('Slowking', 'Seek Inspiration');
  let s = at([['Slowpoke', 2], [SK, 1], ['Munkidori', 2], ['Fezandipiti ex', 1], ['Judge', 1]], [['Mega Kangaskhan ex', 2], ['Budew', 2]], ['Slowpoke', 'Mega Kangaskhan ex'], [[], ['Budew']]);
  s = onTop(s, '0:active', SK);
  let a = structuredClone(s); setTop(a, 'Munkidori');
  a = atk(a, 'Seek Inspiration'); assert.ok(find(a, 0, 'discard', 'Munkidori'));
  a = choose(a, ['Mind Bend']);
  assert.equal(a.players[1].active.damage, 60); assert.equal(a.players[1].active.cond.rot, 'confused');
  let b = structuredClone(s); setTop(b, 'Fezandipiti ex');
  b = atk(b, 'Seek Inspiration'); assert.equal(b.pending, null); assert.equal(b.players[1].active.damage, 0);
  let c = structuredClone(s); setTop(c, 'Judge');
  c = atk(c, 'Seek Inspiration'); assert.equal(c.pending, null); assert.ok(find(c, 0, 'discard', 'Judge'));
});

test('Ninja Spinner: Neo Upper Energy su Mega Greninja ex (Fase 2) conta come Energia Acqua da riprendere in mano (+80)', () => {
  let s = at(['Froakie', 'Mega Greninja ex', 'Neo Upper Energy'], [['Mega Kangaskhan ex', 4]], ['Froakie', 'Mega Kangaskhan ex']);
  s = onTop(s, '0:active', 'Mega Greninja ex');
  const neo = find(s, 0, 'deck', 'Neo Upper Energy') || find(s, 0, 'hand', 'Neo Upper Energy') || find(s, 0, 'prizes', 'Neo Upper Energy');
  for (const z of ['deck', 'hand', 'prizes']) { const k = s.players[0][z].indexOf(neo); if (k >= 0) s.players[0][z].splice(k, 1); }
  s.players[0].active.energy.push(neo);
  s = A(s, { type: 'attack', name: 'Ninja Spinner' }).state;   // Neo Upper pays the two Water by itself
  assert.deepEqual(opts(s), [neo]);
  s = choose(s, [neo]);
  assert.ok(s.players[0].hand.includes(neo));
  assert.equal(s.players[1].active.damage, 200);
});
