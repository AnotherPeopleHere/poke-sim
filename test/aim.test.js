// “card, then target”: where each move of a card is tapped
import test from 'node:test';
import assert from 'node:assert/strict';
import { aimPlan, retreatPlan } from '../src/aim.js';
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
