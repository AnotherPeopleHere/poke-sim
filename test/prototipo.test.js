import test from 'node:test';
import assert from 'node:assert/strict';
import { db } from './helpers.js';
import { creaScena } from '../prototipo/scena.js';
import { differenze, posizioni } from '../prototipo/differenze.js';

test('prototipo: la sequenza si gioca per intero con il motore, e ogni passo mostra quello che è successo', () => {
  const { g, passi } = creaScena(db), D = [];
  for (const p of passi) { const prima = g.state, { state } = g.do(p.azione()); D.push(differenze(prima, state)); }
  const [pesca, energia, attacco, segnalini, promuove] = D;
  assert.deepEqual(pesca.mosse.map(m => [m.da.z, m.a.z, m.a.p]), [['deck', 'hand', 0]]);
  assert.deepEqual(energia.mosse.map(m => [m.da.z, m.a.parte]), [['hand', 'energy']]);
  assert.deepEqual(attacco.danni.map(x => x.n), [200]);
  assert.deepEqual(segnalini.danni.map(x => x.n), [30, 30]);
  assert.equal(segnalini.ko.length, 1); assert.equal(segnalini.ko[0].carte.length, 4);   // Zorua, Zoroark ex e 2 Energie
  assert.equal(segnalini.premi.length, 2);
  assert.deepEqual(segnalini.mosse, []);   // le carte del KO e i premi non si muovono due volte
  assert.ok(promuove.mosse.some(m => m.da.posto === 'bench' && m.a.posto === 'active'));
});

test('prototipo: ogni carta ha un posto solo, anche dopo un KO', () => {
  const { g, passi } = creaScena(db);
  for (const p of passi) { g.do(p.azione()); assert.equal(posizioni(g.state).size, 120); }
});
