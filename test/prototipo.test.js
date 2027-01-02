import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { db } from './helpers.js';
import { creaScena } from '../prototipo/scena.js';
import { differenze, posizioni } from '../prototipo/differenze.js';
import { normalizza, DI_SERIE } from '../prototipo/bustine.js';
import { proietta, PROSPETTIVA, OCCHIO_Y } from '../prototipo/campo.js';
import { CAMPI } from '../prototipo/campi/index.js';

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

test('prototipo: le scelte salvate di bustine e campo si completano, quelle rovinate tornano di serie', () => {
  assert.deepEqual(normalizza(null), DI_SERIE);
  const x = normalizza({ campo: 'toString', varianti: { bosco: 'notte', tavolo: 'valueOf' }, bustine: [{ motivo: 'righe', c1: '#ABCDEF', c2: 'red;}' }, 3] });
  assert.equal(x.campo, DI_SERIE.campo);
  assert.deepEqual(x.varianti, { ...DI_SERIE.varianti, bosco: 'notte' });
  assert.deepEqual(x.bustine[0], { motivo: 'righe', c1: '#ABCDEF', c2: DI_SERIE.bustine[0].c2 });
  assert.deepEqual(x.bustine[1], DI_SERIE.bustine[1]);
});

test('prototipo: il campo usa la stessa prospettiva del tavolo', () => {
  const css = readFileSync(new URL('../prototipo/style.css', import.meta.url), 'utf8');
  assert.match(css, new RegExp(`perspective:${PROSPETTIVA}px;perspective-origin:50% ${OCCHIO_Y * 100}%`));
  const v = { W0: 1000, H0: 800, cy: 400, rx: 30 }, [x, y] = proietta(v, 0, 0, 0);
  assert.deepEqual([x, y], [500, 400]);
  assert.ok(proietta(v, 0, -200, 0)[2] < proietta(v, 0, 200, 0)[2]);   // lontano è più piccolo
});

test('prototipo: ogni campo ha un nome, almeno due versioni e quello che serve per disegnarlo', () => {
  for (const [k, c] of Object.entries(CAMPI)) {
    assert.ok(c.nome && typeof c.disegna === 'function', k); assert.ok(Object.keys(c.varianti).length >= 2, k);
    for (const x of Object.values(c.varianti)) assert.ok(x.nome, k);
    if (c.festa || c.aria === 'flash') assert.equal(typeof c.punti, 'function', k);
  }
});
