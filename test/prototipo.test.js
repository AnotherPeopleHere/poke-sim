import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { db } from './helpers.js';
import { creaScena } from '../prototipo/scena.js';
import { differenze, posizioni } from '../prototipo/differenze.js';
import { normalizza, DI_SERIE, CAMPI, ORE, MOTIVI, dorso } from '../prototipo/aspetto.js';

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

test('prototipo: le scelte salvate di campo e bustine si completano, quelle rovinate tornano di serie', () => {
  assert.deepEqual(normalizza(null), DI_SERIE);
  const x = normalizza({ campo: 'toString', ora: 'notte', bustine: [{ motivo: 'righe', c1: '#ABCDEF', c2: 'red;}' }, 3] });
  assert.equal(x.campo, DI_SERIE.campo); assert.equal(x.ora, 'notte');
  assert.deepEqual(x.bustine[0], { motivo: 'righe', c1: '#ABCDEF', c2: DI_SERIE.bustine[0].c2 });
  assert.deepEqual(x.bustine[1], DI_SERIE.bustine[1]);
});

test('prototipo: ogni campo ha la sua immagine e la sua anteprima, e ogni motivo disegna una bustina', () => {
  assert.deepEqual(Object.keys(ORE), ['alba', 'giorno', 'notte']);
  for (const k of Object.keys(CAMPI)) for (const d of ['', 'mini/']) assert.ok(existsSync(new URL(`../prototipo/campi/${d}${k}.webp`, import.meta.url)), d + k);
  for (const motivo of Object.keys(MOTIVI)) assert.match(dorso({ motivo, c1: '#112233', c2: '#445566' }), /linear-gradient\(#112233,#112233\)$/);
});
