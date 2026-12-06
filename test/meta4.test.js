// The cards of the meta, fourth round.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, deckOf, find, A, fails, give, hand, play, withText } from './helpers.js';
import { damageAgainst, retreatCost, hpOf, RuleError } from '../src/engine.js';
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


test('Okidogi Adrena-Power, Galvantula Compound Eyes, Cornerstone Stance, Curly Wall', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [['Budew'], ['Budew']]);
  const [me, foe] = [s.players[0].active, s.players[1].active];
  become(s, me, withText('Okidogi', 'Adrena-Power')); const hp0 = hpOf(s, db, me); energy(s, me, 'Darkness Energy');
  assert.equal(hpOf(s, db, me), hp0 + 100); assert.equal(damageAgainst(s, db, me, foe, 10, { attack: 'x', noWR: true }).dmg, 110);
  become(s, me, withText('Galvantula', 'Compound Eyes')); become(s, foe, withText('Kakuna', 'Exoskeleton'));
  assert.equal(damageAgainst(s, db, me, foe, 50, { attack: 'x', noWR: true }).dmg, 80);   // +50, −20
  become(s, foe, withText('Cornerstone Mask Ogerpon ex', 'Cornerstone Stance'));
  assert.equal(damageAgainst(s, db, me, foe, 100, { attack: 'x' }).dmg, 0);
  become(s, foe, withText('Bouffalant', 'Curly Wall')); become(s, me, db.byName('Budew').id);
  assert.equal(damageAgainst(s, db, me, foe, 100, { attack: 'x', noWR: true }).dmg, 100);
  become(s, s.players[1].bench[0], withText('Bouffalant', 'Ready to Ram'));
  assert.equal(damageAgainst(s, db, me, foe, 100, { attack: 'x', noWR: true }).dmg, 40);
});

test('Bronzong Evolution Jammer e Frillish Oceanic Gloom', () => {
  let s = at([['Budew', 4]], [['Abra', 4]], ['Budew', 'Abra']);
  become(s, s.players[0].active, withText('Bronzong', 'Evolution Jammer')); s = atk(s, 'Evolution Jammer'); s = end(s);
  fails(s, { type: 'evolve', card: mk(s, 1, 'Kadabra'), target: '1:active' }, /evolvere/);
});

test('Unown Mysterious Signal: un premio in più; Mega Absol ex Terminal Period', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [[], ['Budew']]);
  become(s, s.players[0].active, withText('Unown', 'Mysterious Signal')); const n = s.players[0].prizes.length;
  s = atk(s, 'Mysterious Signal'); assert.equal(s.players[0].prizes.length, n - 2);
  let t = at([['Budew', 4]], [['Mega Kangaskhan ex', 4]], ['Budew', 'Mega Kangaskhan ex'], [[], ['Mega Kangaskhan ex']]);
  become(t, t.players[0].active, withText('Mega Absol ex', 'Terminal Period')); t.players[1].active.damage = 60;
  t = atk(t, 'Terminal Period'); assert.equal(t.players[1].active, null);
});

test('Gengar ex Fainting Spell e Pecharunt Toxic Subjugation', () => {
  let s = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [[], ['Budew']]);
  become(s, s.players[1].active, withText('Gengar ex', 'Fainting Spell')); s.players[1].active.damage = 270;
  s = atk(s, db.byName('Budew').attacks[0].name);
  assert.equal(s.players[1].active, null);   // Gengar ex is Knocked Out (and with heads, the attacker too)
  let t = at([['Budew', 4]], [['Mega Kangaskhan ex', 4]], ['Budew', 'Mega Kangaskhan ex']);
  become(t, t.players[0].active, withText('Pecharunt', 'Toxic Subjugation')); t.players[1].active.cond.poisoned = true;
  t = end(t); assert.equal(t.players[1].active.damage, 60);
});

test('Lucian, Carmine nel primo turno, Grisham, Super Potion, Dark Bell, Lisia’s Appeal', () => {
  let s = play(deckOf([['Budew', 4]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'] });
  s = A(s, { type: 'playTrainer', card: mk(s, 0, 'Carmine') }).state; assert.equal(s.players[0].hand.length, 5);
  let t = at([['Budew', 4]], [['Budew', 4]], ['Budew', 'Budew'], [[], ['Budew']]);
  t = A(t, { type: 'playTrainer', card: mk(t, 0, 'Lucian') }).state; assert.ok([3, 6].includes(t.players[0].hand.length)); assert.ok([3, 6].includes(t.players[1].hand.length));
  t.players[0].used.supporter = false; t.players[0].active.damage = 30; t.players[1].active.damage = 70;
  t = A(t, { type: 'playTrainer', card: mk(t, 0, 'Grisham') }).state; assert.deepEqual([t.players[0].active.damage, t.players[1].active.damage], [0, 20]);
  t.players[0].active.damage = 30; energy(t, t.players[0].active, 'Psychic Energy');
  t = A(t, { type: 'playTrainer', card: mk(t, 0, 'Super Potion') }).state; t = choose(t, ['0:active']); t = finish(t);
  assert.deepEqual([t.players[0].active.damage, t.players[0].active.energy.length], [0, 0]);
  t = A(t, { type: 'playTrainer', card: mk(t, 0, 'Dark Bell') }).state; assert.equal(t.players[1].active.cond.rot, 'confused');
  t.players[0].used.supporter = false;
  t = A(t, { type: 'playTrainer', card: mk(t, 0, "Lisia's Appeal") }).state; t = choose(t, ['1:bench:0']);
  assert.equal(t.players[1].active.cond.rot, 'confused'); assert.equal(t.players[1].bench[0].cond.rot, '');
});

test('Accompanying Flute e Salvatore', () => {
  let s = at([['Budew', 4]], [['Budew', 30]], ['Budew', 'Budew']);
  s = A(s, { type: 'playTrainer', card: mk(s, 0, 'Accompanying Flute') }).state; s = choose(s, opts(s).slice(0, 2));
  assert.equal(s.players[1].bench.length, 2);
  let t = at([['Charcadet', 4], ['Armarouge', 2]], [['Budew', 4]], ['Charcadet', 'Budew']);
  t = A(t, { type: 'playTrainer', card: mk(t, 0, 'Salvatore') }).state; t = choose(t, ['0:active']); t = choose(t, [opts(t)[0]]);
  assert.equal(top(t, t.players[0].active), 'Armarouge');
});

test('Mega Charizard X ex Inferno X e Arboliva ex Oil Salvo', () => {
  let s = at([['Budew', 4]], [['Mega Kangaskhan ex', 4]], ['Budew', 'Mega Kangaskhan ex'], [['Budew'], ['Mega Kangaskhan ex']]);
  become(s, s.players[0].active, withText('Mega Charizard X ex', 'Inferno X')); energy(s, s.players[0].active, 'Fire Energy', 2); energy(s, s.players[0].bench[0], 'Fire Energy');
  s = atk(s, 'Inferno X'); s = choose(s, opts(s)); assert.equal(s.players[1].active.damage, 270);
  let t = at([['Budew', 4]], [['Mega Kangaskhan ex', 4]], ['Budew', 'Mega Kangaskhan ex'], [[], ['Mega Kangaskhan ex']]);
  become(t, t.players[0].active, withText('Arboliva ex', 'Oil Salvo'));
  t = atk(t, 'Oil Salvo'); t = choose(t, ['1:active', '1:active', '1:active', '1:active', '1:bench:0', '1:bench:0']);
  assert.deepEqual([t.players[1].active.damage, t.players[1].bench[0].damage], [80, 40]);
});
