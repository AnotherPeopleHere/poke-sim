import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { db, list } from './helpers.js';
import { Game } from '../src/game.js';
import { botMove } from '../src/bot.js';
import { creaScena } from './scena.js';
import { differenze, posizioni } from '../ui/tavolo/differenze.js';
import { ventaglio } from '../ui/tavolo/ventaglio.js';
import { umore, altezza, spartito, BRANI } from '../ui/tavolo/musica.js';
import { normalizza, DI_SERIE, CAMPI, ORE, MOTIVI, dorso } from '../ui/tavolo/aspetto.js';

test('tavolo grafico: la sequenza si gioca per intero con il motore, e ogni passo mostra quello che è successo', () => {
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

test('tavolo grafico: ogni carta ha un posto solo, anche dopo un KO', () => {
  const { g, passi } = creaScena(db);
  for (const p of passi) { g.do(p.azione()); assert.equal(posizioni(g.state).size, 120); }
});

test('tavolo grafico: le scelte salvate di campo e bustine si completano, quelle rovinate tornano di serie', () => {
  assert.deepEqual(normalizza(null), DI_SERIE);
  const x = normalizza({ campo: 'toString', ora: 'notte', bustine: [{ motivo: 'righe', c1: '#ABCDEF', c2: 'red;}' }, 3] });
  assert.equal(x.tavolo, 'classico'); assert.equal(normalizza({ tavolo: 'grafico', vel: 'boh' }).tavolo, 'grafico'); assert.equal(normalizza({ vel: 'boh' }).vel, 'normale'); assert.equal(normalizza({ musica: 'spenta' }).musica, 'spenta'); assert.equal(normalizza({ musica: 9 }).musica, 'bassa');
  assert.equal(x.campo, DI_SERIE.campo); assert.equal(x.ora, 'notte');
  assert.deepEqual(x.bustine[0], { motivo: 'righe', c1: '#ABCDEF', c2: DI_SERIE.bustine[0].c2 });
  assert.deepEqual(x.bustine[1], DI_SERIE.bustine[1]);
});

test('tavolo grafico: ogni campo ha la sua immagine e la sua anteprima, e ogni motivo disegna una bustina', () => {
  assert.deepEqual(Object.keys(ORE), ['alba', 'giorno', 'notte']);
  for (const k of Object.keys(CAMPI)) for (const d of ['', 'mini/']) assert.ok(existsSync(new URL(`../ui/tavolo/campi/${d}${k}.webp`, import.meta.url)), d + k);
  for (const motivo of Object.keys(MOTIVI)) assert.match(dorso({ motivo, c1: '#112233', c2: '#445566' }), /linear-gradient\(#112233,#112233\)$/);
});

test('tavolo grafico: in una partita intera ogni carta ha sempre un posto, e KO e Premi sono quelli del motore', () => {
  const g = new Game(db, { decks: [list('zoroark').cards, list('talonflame').cards], names: ['A', 'B'], seed: 2 }), mem = [{}, {}];
  g.do({ type: 'start' }); let ko = 0, premi = 0, passi = 0;
  while (g.state.phase !== 'over' && passi++ < 3000) {
    const s = g.state, q = s.pending, chi = s.phase === 'setup' ? [0, 1].find(p => botMove(structuredClone(s), db, p, structuredClone(mem[p]))) : q ? (q.type === 'choice' ? q.player : q.players[0]) : s.current;
    g.do(chi == null ? { type: 'ready' } : botMove(s, db, chi, mem[chi]));
    const dopo = g.state, d = differenze(s, dopo), prima = posizioni(s), ora = posizioni(dopo), via = new Set([...d.ko.flatMap(k => k.carte), ...d.premi.map(x => x.iid)]);
    assert.equal(ora.size, 120);
    for (const m of d.mosse) { assert.ok(!via.has(m.iid), 'una carta mostrata due volte'); assert.ok(prima.has(m.iid) && ora.has(m.iid)); }
    for (const k of d.ko) for (const iid of k.carte) assert.equal(prima.get(iid).z, 'slot');
    for (const x of d.premi) assert.deepEqual([prima.get(x.iid).z, ora.get(x.iid).z], ['prizes', 'hand']);
    ko += d.ko.length; premi += d.premi.length;
  }
  assert.equal(g.state.phase, 'over'); assert.ok(ko > 0);
  assert.equal(premi, 12 - g.state.players[0].prizes.length - g.state.players[1].prizes.length);
});

test('tavolo grafico: la mano è un arco di cerchio, simmetrico e con le carte alla stessa distanza', () => {
  for (const n of [1, 2, 7, 15, 40]) {
    const V = Array.from({ length: n }, (_, i) => ventaglio(i, n, 50, 2.6));
    V.forEach((a, i) => { const b = V[n - 1 - i]; assert.ok(Math.abs(a.x + b.x) < 1e-9 && Math.abs(a.giu - b.giu) < 1e-9 && Math.abs(a.gradi + b.gradi) < 1e-9); assert.ok(Math.abs(a.gradi) <= 13 + 1e-9); });
    const D = V.slice(1).map((a, i) => Math.hypot(a.x - V[i].x, a.giu - V[i].giu)); for (const d of D) assert.ok(Math.abs(d - 50) < .1, `${n}: ${d}`);
  }
});

test('tavolo grafico: la musica segue le carte Premio', () => {
  const s = (a, b, phase = 'play', winner = null) => ({ phase, winner, players: [a, b].map(n => ({ prizes: Array(n).fill('x') })) });
  assert.equal(umore(s(0, 0, 'setup'), 0), 'partita'); assert.equal(umore(s(6, 3), 0), 'partita');
  assert.equal(umore(s(2, 4), 0), 'vicino'); assert.equal(umore(s(2, 4), 1), 'pericolo'); assert.equal(umore(s(4, 1), 0), 'pericolo');
  assert.equal(umore(s(1, 2), 0), 'vicino'); assert.equal(umore(s(1, 1), 0), 'pericolo');   // alla pari il finale è teso
  assert.equal(umore(s(5, 2), null), 'vicino');   // in due sullo stesso dispositivo non si tifa per nessuno
  assert.equal(umore(s(0, 3, 'over', 0), 0), 'vittoria'); assert.equal(umore(s(0, 3, 'over', 0), 1), 'sconfitta');
});

test('tavolo grafico: ogni brano ha tutte le battute intere e note che si possono suonare', () => {
  assert.equal(altezza('A4'), 69); assert.equal(altezza('Bb4'), altezza('A#4'));
  for (const [k, b] of Object.entries(BRANI)) {
    const battute = b.canto.split('|').map(x => x.trim().split(/\s+/).length); assert.deepEqual(battute, b.accordi.split(' ').map(() => 8), k);
    for (const v of ['cassa', 'rullante', 'piatto']) assert.equal(b[v].length, 8, k + v);
    spartito(b).forEach((P, i, tutti) => { for (const n of P) assert.ok(i + n.lunga <= tutti.length && (n.alta == null || n.alta > 30 && n.alta < 90), k); });
  }
});
