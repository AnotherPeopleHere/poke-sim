// “card, then target”: where each move of a card is tapped
import test from 'node:test';
import assert from 'node:assert/strict';
import { aimPlan, retreatPlan, pickPlan, pickMove } from '../src/aim.js';
const m = action => ({ label: 'x', action });

test('Energia, evoluzioni e Oggetti Pokémon: un bersaglio per ogni Pokémon', () => {
  const p = aimPlan([m({ type: 'attachEnergy', card: 'e', target: '0:active' }), m({ type: 'attachEnergy', card: 'e', target: '0:bench:1' })]);
  assert.deepEqual(Object.keys(p.slots), ['0:active', '0:bench:1']); assert.equal(p.free.length, 0); assert.match(p.hint, /assegnarla/);
  assert.match(aimPlan([m({ type: 'evolve', card: 'c', target: '0:bench:0' })]).hint, /evolve/);
});
test('Rare Candy con due Fasi 2 in mano: due mosse sullo stesso Pokémon', () => {
  const p = aimPlan(['Dusknoir', 'Dusknoir', 'Dragapult ex'].map((label, i) => ({ label, action: { type: 'rareCandy', candy: 'r', card: 'c' + i, target: '0:active' } })));
  assert.deepEqual(p.slots['0:active'].map(x => x.label), ['Dusknoir', 'Dragapult ex']);   // two copies of the same card: one move
});
test('un Pokémon Base va in panchina; nella preparazione prima nel posto attivo', () => {
  const b = m({ type: 'bench', player: 0, card: 'b' }), act = m({ type: 'setActive', player: 0, card: 'b' });
  assert.deepEqual(aimPlan([b]).bench, b.action);
  assert.deepEqual(aimPlan([act], false).spot, act.action);
  const p = aimPlan([b, act], true); assert.deepEqual([p.bench, p.spot, p.slots['0:active']], [b.action, null, [act]]);
});
test('Strumenti, Aiuto e Stadi non hanno un bersaglio', () => {
  const p = aimPlan([m({ type: 'playTrainer', card: 't' })]); assert.equal(p.free.length, 1); assert.deepEqual(p.slots, {});
});
test('ritirata: un bersaglio per ogni Pokémon che può entrare', () => {
  assert.deepEqual(Object.keys(retreatPlan(1, [{ type: 'retreat', bench: 0 }, { type: 'retreat', bench: 2 }]).slots), ['1:bench:0', '1:bench:2']);
});
test('un effetto chiede un Pokémon: si tocca sul tavolo, il resto resta in un foglio', () => {
  const boss = { type: 'choice', kind: 'slots', player: 0, options: ['1:bench:0', '1:bench:2'], min: 1, max: 1 }, n = () => 3;
  const k = pickPlan(boss, n);
  assert.deepEqual([k.refs, k.one], [['1:bench:0', '1:bench:2'], true]);
  assert.deepEqual(pickMove(k, ['1:bench:2']), { type: 'choose', picks: ['1:bench:2'] });
  assert.equal(pickPlan({ ...boss, max: 2 }, n).one, false); assert.equal(pickPlan({ ...boss, min: 0 }, n).one, false);
  assert.equal(pickPlan(boss, n, p => p !== 0), null);   // the bot chooses by itself
  for (const q of [null, { ...boss, options: [] }, { ...boss, kind: 'cards' }, { ...boss, kind: 'number' }]) assert.equal(pickPlan(q, n), null);
});
test('dopo un KO: il nuovo attivo si tocca in panchina, uno alla volta se sono due', () => {
  const q = { type: 'promote', players: [0, 1] }, n = p => p ? 1 : 2;
  assert.deepEqual(pickPlan(q, n).refs, ['0:bench:0', '0:bench:1']);
  const k = pickPlan(q, n, p => p === 1); assert.deepEqual([k.player, k.refs], [1, ['1:bench:0']]);
  assert.deepEqual(pickMove(k, ['1:bench:0']), { type: 'promote', player: 1, bench: 0 });
  assert.equal(pickPlan({ type: 'promote', players: [1] }, n, p => p === 0), null);
});
test('segnalini da distribuire: un tocco ciascuno, anche più volte sullo stesso Pokémon', () => {
  const q = { type: 'choice', kind: 'spread', player: 0, options: ['1:bench:0', '1:bench:1'], total: 6, min: 6, max: 6 }, k = pickPlan(q, () => 2);
  assert.deepEqual([k.spread, k.min, k.max, k.one], [true, 6, 6, false]);
  assert.deepEqual(pickMove(k, ['1:bench:0', '1:bench:0', '1:bench:1']).picks, ['1:bench:0', '1:bench:0', '1:bench:1']);
  assert.equal(pickPlan({ ...q, total: 1 }, () => 2).one, true);   // a single Energy: the first tap is the answer
});
