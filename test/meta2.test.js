// The cards of the meta, second round (about 2–4% of the archetype decks): one test (at least) per card.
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
test("Xerosic's Machinations: l'avversario sceglie e scarta fino a 3 carte", () => {
  let s = at([['Budew', 4], "Xerosic's Machinations"], [['Budew', 4]], ['Budew', 'Budew']);
  const n = s.players[1].hand.length;
  s = A(s, { type: 'playTrainer', card: give(s, 0, "Xerosic's Machinations") }).state;
  assert.equal(s.pending.player, 1); assert.equal(s.pending.min, n - 3);
  s = choose(s, opts(s).slice(0, n - 3)); assert.equal(s.players[1].hand.length, 3);
});

test("Team Rocket's Ariana, Proton, Archer e Giovanni", () => {
  let s = play(deckOf([["Team Rocket's Murkrow", 4], "Team Rocket's Proton"]), deckOf([['Budew', 4]]), { active: ["Team Rocket's Murkrow", 'Budew'] });
  s = A(s, { type: 'playTrainer', card: give(s, 0, "Team Rocket's Proton") }).state;   // also in the first turn of who goes first
  assert.ok(opts(s).every(i => nameOf(s, i) === "Team Rocket's Murkrow"));
  let a = at([["Team Rocket's Murkrow", 4], "Team Rocket's Ariana"], [['Budew', 4]], ["Team Rocket's Murkrow", 'Budew']);
  a.players[0].hand.splice(2); a = A(a, { type: 'playTrainer', card: give(a, 0, "Team Rocket's Ariana") }).state;
  assert.equal(a.players[0].hand.length, 8);
  let r = at([["Team Rocket's Murkrow", 4], "Team Rocket's Archer"], [['Budew', 4]], ["Team Rocket's Murkrow", 'Budew']);
  fails(r, { type: 'playTrainer', card: give(r, 0, "Team Rocket's Archer") }, /Team Rocket/);
  r.players[0].koTROn = r.turn - 1; r = A(r, { type: 'playTrainer', card: hand(r, 0, "Team Rocket's Archer") }).state;
  assert.deepEqual([r.players[0].hand.length, r.players[1].hand.length], [5, 3]);
  let g = at([["Team Rocket's Murkrow", 4], "Team Rocket's Giovanni"], [['Budew', 2], ['Mega Kangaskhan ex', 2]], ["Team Rocket's Murkrow", 'Budew'], [["Team Rocket's Murkrow"], ['Mega Kangaskhan ex']]);
  g = A(g, { type: 'playTrainer', card: give(g, 0, "Team Rocket's Giovanni") }).state; g = choose(g, ['0:bench:0']); g = choose(g, ['1:bench:0']);
  assert.equal(top(g, g.players[1].active), 'Mega Kangaskhan ex');
});

test("Gladion's Final Battle: solo come ultima carta, +80 ai Pokémon senza Regola", () => {
  let s = at([['Budew', 4], "Gladion's Final Battle"], [['Mega Kangaskhan ex', 4]], ['Budew', 'Mega Kangaskhan ex']);
  fails(s, { type: 'playTrainer', card: give(s, 0, "Gladion's Final Battle") }, /ultima carta/);
  s.players[0].hand = [hand(s, 0, "Gladion's Final Battle")];
  s = A(s, { type: 'playTrainer', card: s.players[0].hand[0] }).state;
  assert.equal(damageAgainst(s, db, s.players[0].active, s.players[1].active, 10, { attack: 'x' }).dmg, 90);
});

test('Eri, Tasty Rice Ball, Explorer’s Guidance, Colress’s Tenacity', () => {
  let s = at([['Budew', 4], 'Eri', ['Tasty Rice Ball', 3], "Explorer's Guidance", "Colress's Tenacity", 'Prism Tower'], [['Budew', 4], ['Ultra Ball', 3]], ['Budew', 'Budew']);
  s.players[1].hand.push(pull(s, 1, 'Ultra Ball'), pull(s, 1, 'Ultra Ball'));
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Eri') }).state; assert.equal(s.pending.max, 2);
  assert.deepEqual([...s.pending.shown].sort(), [...s.players[1].hand].sort(), 'si vede tutta la mano dell’avversario');
  s = choose(s, opts(s).slice(0, 2));
  assert.equal(s.players[1].discard.filter(i => nameOf(s, i) === 'Ultra Ball').length, 2);
  toDiscard(s, 0, 'Tasty Rice Ball'); s.players[0].active.damage = 20;
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Tasty Rice Ball') }).state; assert.equal(s.players[0].active.damage, 0);
  s = end(end(s)); const eg = give(s, 0, "Explorer's Guidance"), n = s.players[0].hand.length, six = s.players[0].deck.slice(0, 6);
  s = A(s, { type: 'playTrainer', card: eg }).state; s = choose(s, six.slice(0, 2));
  assert.equal(s.players[0].hand.length, n - 1 + 2); assert.ok(six.slice(2).every(i => s.players[0].discard.includes(i)));
  s = end(end(s));
  s.players[0].deck.push(pull(s, 0, 'Prism Tower'));
  const ct = pull(s, 0, "Colress's Tenacity"); s.players[0].hand.push(ct);
  s = A(s, { type: 'playTrainer', card: ct }).state; s = choose(s, [opts(s)[0]]); s = choose(s, [opts(s)[0]]);
  assert.ok(hand(s, 0, 'Prism Tower'));
});

test('Roto-Stick, Miracle Headset, Hassel, Larry’s Skill', () => {
  let s = at([['Budew', 4], 'Roto-Stick', 'Miracle Headset', 'Hassel', ['Judge', 2], "Larry's Skill"], [['Budew', 4]], ['Budew', 'Budew']);
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Roto-Stick') }).state;
  if (s.pending) s = choose(s, []);
  toDiscard(s, 0, 'Judge', 2);
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Miracle Headset') }).state; s = choose(s, opts(s));
  assert.equal(s.players[0].hand.filter(i => nameOf(s, i) === 'Judge').length, 2);
  fails(s, { type: 'playTrainer', card: give(s, 0, 'Hassel') }, /KO/);
  s.players[0].koOn = s.turn - 1; s = A(s, { type: 'playTrainer', card: hand(s, 0, 'Hassel') }).state;
  assert.equal(s.pending.max, 3);
  let l = at([['Budew', 4], "Larry's Skill", 'Judge'], [['Budew', 4]], ['Budew', 'Budew']);
  l = A(l, { type: 'playTrainer', card: give(l, 0, "Larry's Skill") }).state;
  for (let k = 0; k < 3; k++) l = choose(l, [opts(l)[0]]);
  assert.equal(l.players[0].hand.length, 3);
});

test("Janine's Secret Art: Energie Oscurità dal mazzo, l'attivo è avvelenato", () => {
  let s = at([['Zorua', 4], ['Darkness Energy', 4], "Janine's Secret Art"], [['Budew', 4]], ['Zorua', 'Budew'], [['Zorua'], []]);
  s = A(s, { type: 'playTrainer', card: give(s, 0, "Janine's Secret Art") }).state;
  s = choose(s, ['0:active', '0:bench:0']); s = choose(s, opts(s).slice(0, 2));
  assert.deepEqual([s.players[0].active.energy.length, s.players[0].bench[0].energy.length], [1, 1]);
  assert.ok(s.players[0].active.cond.poisoned);
});

/* ---------- Pokémon ---------- */
test("Hide 'n' Sneak: niente effetti di attacchi e Abilità, ma i danni sì", () => {
  const S = withText('Shuppet', "Hide 'n' Sneak");
  let s = at([['Munkidori', 2]], [[S, 2], ['Budew', 2]], ['Munkidori', 'Shuppet'], [[], ['Shuppet']]);
  s = atk(s, 'Mind Bend', { damage: 10 }); assert.equal(s.players[1].active.cond.rot, '');
  assert.ok(s.players[1].active.damage > 0);
  let d = at([['Duskull', 2], 'Dusclops'], [[S, 2]], ['Duskull', 'Shuppet'], [[], ['Shuppet']]);
  onTop(d, '0:active', 'Dusclops'); d = ab(d, '0:active', 'Cursed Blast'); d = choose(d, ['1:bench:0']);
  assert.equal(d.players[1].bench[0].damage, 0);
});

test('Crustle, Rabsca, Repelling Veil, Life-Locked: protezioni', () => {
  const C = withText('Crustle', 'Mysterious Rock Inn');
  let s = at([['Mega Kangaskhan ex', 2], ['Budew', 2]], [['Dwebble', 2], [C, 1]], ['Mega Kangaskhan ex', 'Dwebble'], [['Budew'], []]);
  onTop(s, '1:active', 'Crustle');
  assert.equal(damageAgainst(s, db, s.players[0].active, s.players[1].active, 200, { attack: 'x' }).dmg, 0);
  assert.ok(damageAgainst(s, db, s.players[0].bench[0], s.players[1].active, 20, { attack: 'x' }).dmg > 0);
  // an attack that ignores the effects on the Active Pokémon (Shred) goes through the Ability (a note of the group)
  assert.equal(damageAgainst(s, db, s.players[0].active, s.players[1].active, 70, { attack: 'Shred', ignoreEffects: true }).dmg, 70);
  const R = withText('Rabsca', 'Spherical Shield');
  let r = at([['Budew', 4]], [['Rellor', 2], [R, 1], ['Budew', 2]], ['Budew', 'Rellor'], [[], ['Budew']]);
  onTop(r, '1:active', 'Rabsca');
  assert.equal(damageAgainst(r, db, r.players[0].active, r.players[1].bench[0], 50, { attack: 'x' }).dmg, 0);
  const Y = withText('Yveltal', 'Life-Locked');
  let y = at([[Y, 2]], [['Budew', 4]], ['Yveltal', 'Budew']); y.players[1].active.damage = 20;
  y = A(y, { type: 'damage', target: '1:active', amount: -20 }).state; assert.equal(y.players[1].active.damage, 20);
});

test('Call for Family, Clutch, Furtive Drop, Collect, Summoning Jutsu', () => {
  const D = withText('Drilbur', 'Call for Family');
  let s = at([[D, 2], ['Budew', 3]], [['Budew', 4]], ['Drilbur', 'Budew']);
  s = atk(s, 'Call for Family'); s = choose(s, opts(s).slice(0, 2)); assert.equal(s.players[0].bench.length, 2);
  const Y = withText('Yveltal', 'Clutch');
  let y = at([[Y, 2]], [['Mega Kangaskhan ex', 4]], ['Yveltal', 'Mega Kangaskhan ex']);
  y = atk(y, 'Clutch'); assert.equal(y.players[1].active.fx.noRetreatOn, y.turn + 1);
  const P = withText('Poltchageist', 'Furtive Drop');
  let p = at([[P, 2]], [['Budew', 4]], ['Poltchageist', 'Budew']); p = atk(p, 'Furtive Drop'); assert.equal(p.players[1].active.damage, 10);
  const F = withText('Froakie', 'Collect');
  let f = at([[F, 2]], [['Budew', 4]], ['Froakie', 'Budew']); const n = f.players[0].hand.length; f = atk(f, 'Collect'); assert.equal(f.players[0].hand.length, n + 1);
  const G = withText('Frogadier', 'Summoning Jutsu');
  let g = at([[F, 2], [G, 1], ['Budew', 3]], [['Budew', 4]], ['Froakie', 'Budew']); onTop(g, '0:active', 'Frogadier');
  g = atk(g, 'Summoning Jutsu'); assert.equal(g.pending.max, 3);
});

test('Toxtricity, Sinister Surge: Energia Oscurità in panchina e 2 segnalini', () => {
  const T = withText('Toxtricity', 'Sinister Surge');
  let s = at([['Zorua', 2], [T, 1], ['Darkness Energy', 3]], [['Budew', 4]], ['Zorua', 'Budew'], [['Zorua'], []]);
  onTop(s, '0:active', 'Toxtricity');
  s = ab(s, '0:active', 'Sinister Surge'); s = choose(s, [opts(s)[0]]); s = choose(s, ['0:bench:0']);
  assert.deepEqual([s.players[0].bench[0].energy.length, s.players[0].bench[0].damage], [1, 20]);
});

test('Mega Starmie ex, Greninja ex, Moltres, Rabsca, Articuno: danni', () => {
  let s = at([['Staryu', 2], ['Mega Starmie ex', 1]], [['Budew', 2], ['Mega Kangaskhan ex', 2]], ['Staryu', 'Budew'], [[], ['Mega Kangaskhan ex']]);
  onTop(s, '0:active', 'Mega Starmie ex'); s = atk(s, 'Jetting Blow'); s = choose(s, ['1:bench:0']); assert.equal(s.players[1].bench[0].damage, 50);
  const M = withText('Moltres', 'Fighting Wings');
  let m = at([[M, 2]], [['Mega Kangaskhan ex', 4]], ['Moltres', 'Mega Kangaskhan ex']); m = atk(m, 'Fighting Wings'); assert.equal(m.players[1].active.damage, 110);
  const R = withText('Rabsca', 'Psychic');
  let r = at([['Rellor', 2], [R, 1]], [['Mega Kangaskhan ex', 4]], ['Rellor', 'Mega Kangaskhan ex']); onTop(r, '0:active', 'Rabsca'); energize(r, '1:active', 'Psychic Energy', 2);
  r = atk(r, 'Psychic'); assert.equal(r.players[1].active.damage, 70);
  const W = withText('Greninja ex', 'Mirage Barrage');
  let g = at([['Froakie', 2], 'Frogadier', [W, 1]], [['Mega Kangaskhan ex', 4]], ['Froakie', 'Mega Kangaskhan ex'], [[], ['Mega Kangaskhan ex']]);
  onTop(onTop(g, '0:active', 'Frogadier'), '0:active', 'Greninja ex'); energize(g, '0:active', 'Psychic Energy', 3);
  g = atk(g, 'Mirage Barrage'); g = choose(g, opts(g).slice(0, 2)); g = choose(g, opts(g).slice(0, 2));
  assert.deepEqual([g.players[1].active.damage, g.players[1].bench[0].damage], [240, 120]);   // Greninja ex is a Fighting Pokémon: Weakness on the Active
});

test("Team Rocket's Mimikyu, Gemstone Mimicry: usa un attacco del Pokémon Tera attivo", () => {
  let s = at([["Team Rocket's Mimikyu", 2]], [['Teal Mask Ogerpon ex', 4]], ["Team Rocket's Mimikyu", 'Teal Mask Ogerpon ex']);
  s = atk(s, 'Gemstone Mimicry'); assert.ok(opts(s).includes('Myriad Leaf Shower')); s = choose(s, ['Myriad Leaf Shower']);
  assert.ok(s.players[1].active.damage >= 30);
});

test('Mega Lopunny ex, Gale Thrust: +170 se è appena entrato dalla panchina', () => {
  let s = at([['Buneary', 2], ['Mega Lopunny ex', 1], ['Budew', 2]], [['Mega Kangaskhan ex', 4]], ['Budew', 'Mega Kangaskhan ex'], [['Buneary'], []]);
  onTop(s, '0:bench:0', 'Mega Lopunny ex');
  s = A(s, { type: 'retreat', bench: 0, energy: [] }).state;
  s = atk(s, 'Gale Thrust'); assert.equal(s.players[1].active.damage, 230);
});

test('Murkrow Torment, Honchkrow Rocket Feathers, Porygon Hacking, Porygon2 R Command', () => {
  let s = at([["Team Rocket's Murkrow", 2]], [['Mega Kangaskhan ex', 4]], ["Team Rocket's Murkrow", 'Mega Kangaskhan ex']);
  s = atk(s, 'Torment'); s = choose(s, ['Rapid-Fire Combo']); s = end(s);
  fails(s, { type: 'attack', name: 'Rapid-Fire Combo', force: true }, /non può usare/);
  let h = at([["Team Rocket's Murkrow", 2], "Team Rocket's Honchkrow", ["Team Rocket's Petrel", 2]], [['Mega Kangaskhan ex', 4]], ["Team Rocket's Murkrow", 'Mega Kangaskhan ex']);
  onTop(h, '0:active', "Team Rocket's Honchkrow"); h.players[0].hand.push(pull(h, 0, "Team Rocket's Petrel"), pull(h, 0, "Team Rocket's Petrel"));
  h = atk(h, 'Rocket Feathers'); h = choose(h, opts(h)); assert.equal(h.players[1].active.damage, 120);
  let p = at([["Team Rocket's Porygon", 2]], [['Budew', 4]], ["Team Rocket's Porygon", 'Budew']); const n = p.players[1].hand.length;
  p = atk(p, 'Hacking'); p = choose(p, [opts(p)[0]]); assert.equal(p.pending.player, 1); p = choose(p, [opts(p)[0]]); assert.equal(p.players[1].hand.length, n - 1);
  let q = at([["Team Rocket's Porygon", 2], "Team Rocket's Porygon2", ["Team Rocket's Petrel", 3]], [['Mega Kangaskhan ex', 4]], ["Team Rocket's Porygon", 'Mega Kangaskhan ex']);
  onTop(q, '0:active', "Team Rocket's Porygon2"); toDiscard(q, 0, "Team Rocket's Petrel", 3);
  q = atk(q, 'R Command'); assert.equal(q.players[1].active.damage, 60);
});

test('Sinistcha Matcha Spin, Dhelmise Vengeful Anchor: i Pokémon Hide ’n’ Sneak negli scarti', () => {
  const S = withText('Sinistcha', 'Matcha Spin'), P = withText('Poltchageist', "Hide 'n' Sneak"), Sh = withText('Shuppet', "Hide 'n' Sneak");
  let s = at([[P, 4], [S, 1], [Sh, 4]], [['Mega Kangaskhan ex', 4]], ['Poltchageist', 'Mega Kangaskhan ex']);
  onTop(s, '0:active', 'Sinistcha'); toDiscard(s, 0, 'Poltchageist', 3); toDiscard(s, 0, 'Shuppet', 2);
  s = atk(s, 'Matcha Spin'); assert.equal(s.players[1].active.damage, 0);
  toDiscard(s, 0, 'Shuppet'); s = end(end(s)); s = atk(s, 'Matcha Spin'); assert.equal(s.players[1].active.damage, 40);
  const D = withText('Dhelmise', 'Vengeful Anchor');
  let d = at([[D, 2], [Sh, 4]], [['Mega Kangaskhan ex', 4]], ['Dhelmise', 'Mega Kangaskhan ex']); toDiscard(d, 0, 'Shuppet', 4);
  d = atk(d, 'Vengeful Anchor'); assert.equal(d.players[1].active.damage, 170);
});

test('Thwackey, Goldeen, Seaking, Dwebble, Azurill, Riolu, Rellor, Buneary', () => {
  const T = withText('Thwackey', 'Boom Boom Groove'), D = withText('Dipplin', 'Festival Lead');
  let s = at([['Grookey', 2], [T, 1], ['Applin', 2], [D, 1]], [['Budew', 4]], ['Applin', 'Budew'], [['Grookey'], []]);
  onTop(s, '0:bench:0', 'Thwackey'); fails(s, { type: 'ability', target: '0:bench:0', name: 'Boom Boom Groove' }, /Festival Lead/);
  onTop(s, '0:active', 'Dipplin'); s = ab(s, '0:bench:0', 'Boom Boom Groove'); assert.equal(s.pending.max, 1);
  const Sk = withText('Seaking', 'Rapid Draw');
  let k = at([['Goldeen', 2], [Sk, 1]], [['Mega Kangaskhan ex', 4]], ['Goldeen', 'Mega Kangaskhan ex']); onTop(k, '0:active', 'Seaking');
  const n = k.players[0].hand.length; k = atk(k, 'Rapid Draw'); assert.equal(k.players[0].hand.length, n + 2);
  const Dw = withText('Dwebble', 'Ascension');
  let d = at([[Dw, 2], 'Crustle|DRI 186'], [['Budew', 4]], ['Dwebble', 'Budew']); d.players[0].deck.unshift(pull(d, 0, 'Crustle')); d = atk(d, 'Ascension'); d = choose(d, opts(d));
  assert.equal(top(d, d.players[0].active), 'Crustle');
  let a = at([['Azurill', 2], ['Budew', 2]], [['Budew', 4]], ['Azurill', 'Budew'], [['Budew'], []]); a = atk(a, 'Bouncy-Bounce Charge'); a = choose(a, [opts(a)[0]]); a = choose(a, ['0:bench:0']);
  assert.equal(a.players[0].bench[0].energy.length, 1);
  const R = withText('Rellor', 'Slight Intrusion');
  let r = at([[R, 2]], [['Mega Kangaskhan ex', 4]], ['Rellor', 'Mega Kangaskhan ex']); r = atk(r, 'Slight Intrusion'); assert.equal(r.players[0].active.damage, 10);
  const B = withText('Buneary', 'Charm');
  let b = at([[B, 2]], [['Mega Kangaskhan ex', 4]], ['Buneary', 'Mega Kangaskhan ex']); b = atk(b, 'Charm'); assert.equal(b.players[1].active.fx.weak.amount, 20);
});

// a log of the group (Crustle against N's Zoroark, 20/12): Night Joker copying Shred did 0 damage to Crustle
test('Night Joker con Shred di N’s Zekrom passa Mysterious Rock Inn di Crustle', () => {
  const C = withText('Crustle', 'Mysterious Rock Inn');
  let s = at([["N's Zorua", 2], ["N's Zoroark ex", 2], ["N's Zekrom", 1], ['Darkness Energy', 6]], [['Dwebble', 2], [C, 1]], ["N's Zorua", 'Dwebble'], [["N's Zekrom"], []]);
  onTop(s, '0:active', "N's Zoroark ex"); onTop(s, '1:active', 'Crustle'); energize(s, '0:active', 'Darkness Energy', 2);
  s = A(s, { type: 'attack', name: 'Night Joker' }).state;
  if (s.pending && s.pending.kind === 'slots') s = choose(s, [s.pending.options[0]]);
  if (s.pending) s = choose(s, ['Shred']);
  assert.equal(s.players[1].active.damage, 70);
});
