// The cards of the meta, fifth round (the last of the archetype lists).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, deckOf, find, A, fails, give, hand, play, withText } from './helpers.js';
import { damageAgainst, retreatCost, hpOf, attackCost, attacksOf, RuleError } from '../src/engine.js';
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



test('Powerglass: a fine turno un’Energia base dagli scarti al Pokémon attivo', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew']);
  s.players[0].active.tools.push(make(s, db.byName('Powerglass').id)); s.players[0].discard.push(make(s, db.byName('Fire Energy').id));
  s = end(s); assert.equal(s.pending.kind, 'cards'); assert.equal(s.current, 0);
  s = choose(s, opts(s)); assert.equal(s.current, 1); assert.equal(s.players[0].active.energy.length, 1);
});

test('Core Memory: Mega Zygarde ex usa Geobuster', () => {
  let s = at([['Budew', 4]], [['Mega Kangaskhan ex', 4]], ['Budew', 'Mega Kangaskhan ex']);
  const me = s.players[0].active; become(s, me, db.byName('Mega Zygarde ex').id);
  assert.ok(!attacksOf(s, db, me).some(a => a.name === 'Geobuster'));
  me.tools.push(make(s, db.byName('Core Memory').id)); energy(s, me, 'Fighting Energy', 4);
  s = atk(s, 'Geobuster'); assert.equal(s.players[0].active.energy.length, 0); assert.equal(s.players[1].active, null);   // 350 damage: Knocked Out
});

test('Binding Flame, Counter Gain, Metal Defender, Psy Protection, Emperor’s Stance, Resolute Heart', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [['Budew'], []]);
  const [me, foe] = [s.players[0].active, s.players[1].active];
  const r0 = retreatCost(s, db, foe); become(s, s.players[0].bench[0], withText('Mega Chandelure ex', 'Binding Flame'));
  assert.equal(retreatCost(s, db, foe), r0 + 1);
  const a = db.byName('Budew').attacks.find(x => x.cost.includes('Colorless')) || { cost: ['Colorless', 'Colorless'], name: 'x' };
  me.tools.push(make(s, db.byName('Counter Gain').id)); s.players[1].prizes.pop();
  assert.equal(attackCost(s, db, me, { cost: ['Grass', 'Colorless'], name: 'x' }).length, 1);
  become(s, foe, withText('Pikachu ex', 'Resolute Heart'));
  foe.fx = { noWeakOn: s.turn }; become(s, me, db.byName("Cynthia's Gible").id);
  assert.equal(damageAgainst(s, db, me, foe, 20, { attack: 'x' }).dmg, 20);
  foe.fx = { shieldAbOn: s.turn }; become(s, me, withText('Kakuna', 'Exoskeleton'));
  assert.equal(damageAgainst(s, db, me, foe, 100, { attack: 'x' }).dmg, 0);
});

test('Boosted Evolution e Rainbow DNA', () => {
  let s = play(deckOf([['Eevee', 4], ['Sylveon ex', 2]]), deckOf([['Budew', 4]]), { active: ['Eevee', 'Budew'] });
  s = end(end(s));
  const eev = s.players[0].active; become(s, eev, withText('Eevee', 'Boosted Evolution')); eev.playedTurn = s.turn;
  s = A(s, { type: 'evolve', card: mk(s, 0, 'Sylveon ex'), target: '0:active' }).state; assert.equal(top(s, s.players[0].active), 'Sylveon ex');
  let t = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew']);
  become(t, t.players[0].active, db.byName('Eevee ex').id);
  t = A(t, { type: 'evolve', card: mk(t, 0, 'Flareon ex'), target: '0:active' }).state; assert.equal(top(t, t.players[0].active), 'Flareon ex');
});

test('Heatran Incandescent Body, Steel Burst, Stomp Off, Angelite', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [[], ['Budew', 'Budew']]);
  become(s, s.players[1].active, withText('Heatran', 'Incandescent Body'));
  become(s, s.players[0].active, db.byName('Mega Kangaskhan ex').id);   // Budew's Grass attack would be stopped by the Resistance
  s = atk(s, 'Rapid-Fire Combo'); assert.equal(s.players[0].active.cond.burned, true);
  let t = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [[], ['Budew', 'Budew']]);
  become(t, t.players[0].active, withText('Hydreigon ex', 'Crashing Headbutt')); const d = t.players[1].deck.length;
  t = atk(t, 'Crashing Headbutt'); assert.equal(t.players[1].deck.length, d - 3);
  let u = at([['Budew', 4]], [['Mega Kangaskhan ex', 4], ['Budew', 4]], ['Budew', 'Mega Kangaskhan ex'], [[], ['Budew', 'Budew']]);
  become(u, u.players[0].active, withText('Sylveon ex', 'Angelite'));
  u = atk(u, 'Angelite'); u = choose(u, opts(u)); assert.equal(u.players[1].bench.length, 0);
  u = end(u); u = end(u); fails(u, { type: 'attack', name: 'Angelite', force: true }, /precedente/);
});

test('Surfer, Philippe, N’s Plan, Harlequin, Mystery Garden', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [['Budew'], []]);
  s.players[0].hand.splice(0); s = A(s, { type: 'playTrainer', card: mk(s, 0, 'Surfer') }).state; s = choose(s, ['0:bench:0']);
  assert.equal(s.players[0].hand.length, 5);
  energy(s, s.players[0].bench[0], 'Grass Energy', 2); s.players[0].used.supporter = false;
  s = A(s, { type: 'playTrainer', card: mk(s, 0, "N's Plan") }).state; s = choose(s, opts(s));
  assert.equal(s.players[0].active.energy.length, 2);
  s.players[0].used.supporter = false;
  s = A(s, { type: 'playTrainer', card: mk(s, 0, 'Harlequin') }).state;
  assert.deepEqual([s.players[0].hand.length, s.players[1].hand.length].sort(), [3, 5]);
  s = stadium(s, 'Mystery Garden'); s.players[0].hand.splice(0); const e = mk(s, 0, 'Psychic Energy');
  become(s, s.players[0].active, db.byName('Abra').id); become(s, s.players[0].bench[0], db.byName('Abra').id);
  s = A(s, { type: 'useStadium' }).state; s = choose(s, [e]); assert.equal(s.players[0].hand.length, 2);
});

// two cards a player had to do by hand (1/1)
test('Magneton, Overvolt Discharge: fino a 3 Energie base dagli scarti ai Pokémon Lampo, poi va KO', () => {
  const mag = withText('Magneton', 'Overvolt Discharge');
  for (const where of ['bench', 'active']) {
    let s = at([['Magnemite', 4], ['Budew', 2]], [['Budew', 4]], ['Magnemite', 'Budew'], [['Magnemite', 'Budew'], []]);
    const ref = where === 'bench' ? '0:bench:0' : '0:active', other = where === 'bench' ? '0:active' : '0:bench:0';
    become(s, where === 'bench' ? s.players[0].bench[0] : s.players[0].active, mag); s.players[0].discard = [];
    fails(s, { type: 'ability', target: ref, name: 'Overvolt Discharge' }, /scarti/);
    for (const n of ['Lightning Energy', 'Lightning Energy', 'Fire Energy', 'Lightning Energy']) { const i = mk(s, 0, n); s.players[0].hand.splice(s.players[0].hand.indexOf(i), 1); s.players[0].discard.push(i); }
    const prizes = s.players[1].prizes.length;
    s = A(s, { type: 'ability', target: ref, name: 'Overvolt Discharge' }).state;
    assert.equal(s.pending.max, 3); assert.equal(opts(s).length, 4); s = choose(s, opts(s).slice(0, 3));
    assert.ok(!opts(s).includes('0:bench:1'), 'Budew non è Lampo'); s = choose(s, [other, other, other]);
    assert.equal(s.players[1].prizes.length, prizes - 1); assert.equal(s.players[0].discard.filter(i => s.instances[i] === mag).length, 1);
    if (where === 'active') { assert.equal(s.pending.type, 'promote'); s = A(s, { type: 'promote', player: 0, bench: 0 }).state; }
    assert.equal(s.players[0].active.energy.length, 3); assert.equal(s.current, 0, 'il turno continua');
  }
});

test('Rust Syndicate Grunt: dopo un KO scarta un’Energia di un Pokémon dell’avversario a scelta', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [['Budew'], ['Budew']]);
  const c = mk(s, 0, 'Rust Syndicate Grunt'); energy(s, s.players[1].active, 'Psychic Energy', 1); energy(s, s.players[1].bench[0], 'Mist Energy', 1);
  fails(s, { type: 'playTrainer', card: c }, /KO/);
  s.players[0].koOn = s.turn - 1; s = A(s, { type: 'playTrainer', card: c }).state; assert.equal(opts(s).length, 2);
  const pick = opts(s).find(i => nameOf(s, i) === 'Mist Energy'); s = choose(s, [pick]);
  assert.equal(s.players[1].bench[0].energy.length, 0); assert.ok(s.players[1].discard.includes(pick)); assert.ok(s.players[0].used.supporter);
  let t = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew']); t.players[0].koOn = t.turn - 1;
  for (const x of [t.players[1].active]) x.energy = [];
  fails(t, { type: 'playTrainer', card: mk(t, 0, 'Rust Syndicate Grunt') }, /Energie/);
});
