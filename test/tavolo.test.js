import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { db, list } from './helpers.js';
import { Game } from '../src/game.js';
import { botMove } from '../src/bot.js';
import { creaScena } from './scena.js';
import { differenze, posizioni } from '../ui/tavolo/differenze.js';
import { scenaDi, NOMI_GESTI, NOMI_ELEMENTI } from '../ui/tavolo/mosse.js';
import { PEZZI, MODI, QUANTI, molla } from '../ui/tavolo/pezzi.js';
import { COLORI } from '../ui/tavolo/effetti.js';
import { ventaglio } from '../ui/tavolo/ventaglio.js';
import { umore } from '../ui/tavolo/musica.js';
import { BRANI, spartito, altezza, accordo, leggiRiga } from '../ui/tavolo/brani.js';
import { STRUMENTI, campione, serve } from '../ui/tavolo/strumenti.js';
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

test('tavolo grafico: ogni brano ha le battute intere, e le note lunghe del canto stanno nell’accordo', () => {
  assert.equal(altezza('A4'), 69); assert.equal(altezza('Bb4'), altezza('A#4')); assert.deepEqual(accordo('D/F#'), { note: [2, 6, 9], basso: 6 });
  for (const [k, b] of Object.entries(BRANI)) {
    for (const z of b.sezioni) { const A = z.accordi.split(' ').map(x => x.split(',').map(accordo));
      for (const [voce, riga, , sposta = 0] of z.canti) {
        const battute = riga.split('|').map(x => x.trim().split(/\s+/).reduce((n, y) => n + parseInt(y.split(':')[1]), 0)); assert.deepEqual(battute, A.map(() => 16), `${k} ${voce}`);
        for (const n of leggiRiga(riga)) if (n.lunga >= 4) { const B = A[Math.floor(n.passo / 16)], a = B[Math.floor(n.passo % 16 * B.length / 16)]; assert.ok(a.note.includes((n.alta + sposta) % 12), `${k} ${voce} battuta ${Math.floor(n.passo / 16) + 1}: ${n.alta}`); }
      }
      for (const [voce, d] of z.disegni || []) { assert.equal(d.length, 16, k); assert.ok(STRUMENTI[voce], voce); }
      for (const R of [].concat(z.ritmo, z.fine)) for (const d of Object.values(R || {})) assert.ok(!d || d.length === 16, k); }
    const P = spartito(b); assert.ok((b.daCapo || 0) * 16 < P.length);
    P.forEach((x, i) => { for (const n of x) { assert.ok(STRUMENTI[n.voce], n.voce); assert.ok(i + n.lunga <= P.length && (STRUMENTI[n.voce].tamburo ? n.alta == null : n.alta >= 28 && n.alta <= 100), `${k} ${n.voce} ${n.alta}`); } });
  }
});

test('tavolo grafico: ogni strumento usato ha la sua registrazione, pulita e intonata', () => {
  for (const chiave of new Set(Object.values(BRANI).flatMap(b => serve(spartito(b))))) {
    const [voce, r] = chiave.split(':'), { dati } = campione(voce, r === '' ? null : +r); let p = 0, media = 0; for (const v of dati) { assert.ok(Number.isFinite(v), chiave); p = Math.max(p, Math.abs(v)); media += v; }
    assert.ok(p > .98 && p <= 1, `${chiave}: ${p}`); assert.ok(Math.abs(media / dati.length) < .02, `${chiave}: ${media / dati.length}`);
    if (r === '') continue;
    // the strength at the right note and a semitone away from it, in the middle of the recording
    const f0 = 440 * 2 ** ((r - 69) / 12), forza = f => { let a = 0, b = 0; const n = Math.min(12000, dati.length); for (let i = 0; i < n; i++) { const w = 2 * Math.PI * f * i / 32000, h = .5 - .5 * Math.cos(2 * Math.PI * i / n); a += dati[i] * h * Math.cos(w); b += dati[i] * h * Math.sin(w); } return Math.hypot(a, b); };
    if (f0 > 120) assert.ok(forza(f0) > 1.5 * forza(f0 * 2 ** (1 / 12)) && forza(f0) > 1.5 * forza(f0 / 2 ** (1 / 12)), `${chiave} stonato`);
  }
});

test('tavolo grafico: il gesto e l’elemento di un attacco vengono dal nome, o dal tipo del Pokémon', () => {
  const P = (tipo, name, damage = '60', text = '') => [{ types: [tipo], attacks: [{ name, damage, text }] }, name], che = (...a) => { const s = scenaDi(...P(...a), parseInt(a[2] ?? '60') || 0); return [s.gesto, s.elemento]; };
  assert.deepEqual(che('Colorless', 'Thunder Fang'), ['morso', 'Lightning']); assert.deepEqual(che('Dragon', 'Phantom Dive'), ['tuffo', 'Psychic']);
  assert.deepEqual(che('Water', 'Ice Beam'), ['raggio', 'ghiaccio']); assert.deepEqual(che('Darkness', 'Sludge Bomb'), ['proiettili', 'veleno']);
  assert.deepEqual(che('Metal', 'Metal Claw'), ['artigli', 'Metal']); assert.deepEqual(che('Fighting', 'Mega Punch'), ['pugno', 'Fighting']); assert.deepEqual(che('Water', 'Surf'), ['onda', 'Water']);
  assert.deepEqual(che('Psychic', 'Boh'), ['mente', 'Psychic']); assert.deepEqual(che('Grass', 'Boh'), ['carica', 'Grass']);   // senza indizi
  assert.deepEqual(che('Grass', 'Collect', '', 'Draw a card.'), ['aiuto', 'Grass']); assert.deepEqual(che('Grass', 'Stun', '', 'Your opponent’s Active Pokémon is now Paralyzed.'), ['disturbo', 'Grass']);
  assert.deepEqual(che('Fire', 'Targeted Dive', '', 'This attack does 70 damage to 1 of your opponent’s Benched Pokémon.'), ['proiettili', 'Fire']);   // arriva in panchina: si lancia
  assert.equal(scenaDi(...P('Colorless', 'Thunder Fang'), 60).tipo, 'Colorless');   // il segno è di chi attacca, il colpo è della mossa
  const c = P('Fire', 'Tackle'); assert.equal(scenaDi(...c, 60).grande, false); assert.ok(scenaDi(...c, 200).grande); assert.ok(scenaDi(...c, 30, true).grande); assert.ok(scenaDi(...c, 120).forza > scenaDi(...c, 30).forza); assert.equal(scenaDi(...c, 900).forza, 1.3);
});

test('tavolo grafico: ogni attacco delle carte ha una scena che si sa disegnare', () => {
  for (const c of JSON.parse(readFileSync(new URL('../data/cards.json', import.meta.url)))) for (const k of db.cardsNamed(c.n)) for (const a of k.attacks) { const s = scenaDi(k, a.name, parseInt(a.damage) || 0);
    assert.ok(NOMI_GESTI.includes(s.gesto) && NOMI_ELEMENTI.includes(s.elemento) && COLORI[s.elemento], `${k.name}, ${a.name}: ${s.gesto} ${s.elemento}`); }
});

test('tavolo grafico: ogni campo ha qualcosa che si muove, e ciò che oscilla sta fuori dal centro e si ferma', () => {
  assert.deepEqual(Object.keys(PEZZI).sort(), Object.keys(CAMPI).sort());
  for (const [k, { fluido, pezzi, cade }] of Object.entries(PEZZI)) { assert.ok(cade && (fluido || pezzi.length), k); assert.ok(pezzi.length <= QUANTI, k);
    for (const [tipo, x, y, rx, ry, px, py] of pezzi) { assert.ok(MODI[tipo] && [x, y, rx, ry, px, py].every(Number.isFinite), k);
      // the shader does not look for things in the middle of the field
      for (let i = 0; i < 40; i++) { const g = i / 40 * 2 * Math.PI; assert.ok(Math.hypot((x + Math.cos(g) * rx - 672) / 470, (y + Math.sin(g) * ry - 364) / 205) > 1, `${k}: ${tipo} ${x},${y}`); } } }
  for (const [k, M] of Object.entries(MODI)) for (const dt of [.016, .033, .05]) { const x = { a: 0, v: M.w * 1.5 }; let max = 0; for (let t = 0; t < 6; t += dt) { molla(x, M, dt); max = Math.max(max, Math.abs(x.a)); } assert.ok(max > .5 && max < 1.6 && Math.abs(x.a) < .02, `${k} ${dt}: ${max} ${x.a}`); }
});
