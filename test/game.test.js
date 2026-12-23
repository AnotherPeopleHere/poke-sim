import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, list } from './helpers.js';
import { Game } from '../src/game.js';

const basicIn = (s, p) => s.players[p].hand.find(i => { const c = db.get(s.instances[i]); return c.supertype === 'Pokemon' && c.subtypes.includes('Basic'); });
function started(seed = 5) {
  const g = new Game(db, { decks: [list('zoroark').cards, list('talonflame').cards], names: ['Tu', 'Avversario'], seed });
  g.do({ type: 'start', first: 0 });
  for (const p of [0, 1]) g.do({ type: 'setActive', player: p, card: basicIn(g.state, p) });
  g.do({ type: 'ready' });
  return g;
}

test('registro: indietro e avanti ricostruiscono esattamente lo stato', () => {
  const g = started();
  const atReady = g.cursor, handAtReady = [...g.state.players[0].hand];
  g.do({ type: 'endTurn' }); g.do({ type: 'endTurn' });
  assert.equal(g.state.turn, 3);
  g.back(); g.back();
  assert.equal(g.cursor, atReady);
  assert.deepEqual(g.state.players[0].hand, handAtReady);
  g.forward(); g.forward();
  assert.equal(g.state.turn, 3);
});

test('“riprova da qui”: da una mossa passata nasce un ramo nuovo e il vecchio resta', () => {
  const g = started();
  const from = g.cursor;
  g.do({ type: 'endTurn' });
  const oldTip = g.cursor;
  g.goto(from);
  const r = g.do({ type: 'coin', why: 'prova' });
  assert.equal(r.branched, true);
  assert.deepEqual(g.branchesAt(from).sort(), [oldTip, g.cursor].sort());
  assert.equal(g.state.turn, 1);                 // the new line: still turn 1
  g.goto(oldTip); assert.equal(g.state.turn, 2); // the old line is still there
});

test('le mosse vietate non entrano nel registro e danno un messaggio chiaro', () => {
  const g = started();
  const n = g.nodes.length;
  const r = g.try({ type: 'attack', name: 'qualsiasi' });
  assert.equal(r.ok, false);
  assert.match(r.error, /primo turno|non ha l’attacco/);
  assert.equal(g.nodes.length, n);
});

test('note sulle mosse e salvataggio/riapertura identici (JSON)', () => {
  const g = started(11);
  g.do({ type: 'endTurn' });
  g.setNote(g.cursor, 'qui era meglio Boss su Budew');
  const json = JSON.parse(JSON.stringify(g));
  const h = Game.fromJSON(db, json);
  assert.equal(h.nodes[h.cursor].note, 'qui era meglio Boss su Budew');
  assert.deepEqual(h.state, g.state);
  h.toStart(); h.toEnd();
  assert.deepEqual(h.state, g.state);
});

test('la riga del registro: mosse passate e future rispetto al cursore', () => {
  const g = started();
  g.do({ type: 'endTurn' }); g.do({ type: 'endTurn' });
  g.back();
  const { past, future } = g.line();
  assert.equal(future.length, 1);
  assert.equal(past.at(-1), g.cursor);
});

test('una partita salvata con regole vecchie si riapre: le mosse non più valide (e le seguenti) restano fuori', () => {
  const g = started(7);
  g.do({ type: 'endTurn' });
  const good = g.cursor, stateGood = g.state;
  g.do({ type: 'endTurn' }); g.do({ type: 'endTurn' });
  const json = JSON.parse(JSON.stringify(g));
  json.nodes[good + 1].action = { type: 'attack', name: 'una mossa che con le regole nuove non vale più' };   // as if the rules had changed
  const h = Game.fromJSON(db, json);
  assert.equal(h.dropped, 2);
  assert.equal(h.nodes.length, good + 1);
  assert.equal(h.cursor, good);
  assert.equal(h.nodes[good].next, null);
  assert.deepEqual(h.state, stateGood);
  assert.equal(Game.fromJSON(db, JSON.parse(JSON.stringify(g))).dropped, 0);
});

test('rename: la stessa partita con altri nomi (chi guarda una partita condivisa legge il nome dell’autore)', () => {
  const g = new Game(db, { decks: [list('zoroark').cards, list('talonflame').cards], names: ['Tu', 'Avversario'], seed: 5 });
  g.do({ type: 'start' }); g.back(); g.do({ type: 'start' }); g.setNote(1, 'Tu, qui, no');   // two lines from the same move
  const same = JSON.stringify(g.toJSON()), log = g.nodes[2].log.join(' ');
  g.rename(['Anna', 'Avversario']);
  assert.equal(g.state.players[0].name, 'Anna'); assert.equal(g.cursor, 2); assert.equal(g.nodes[1].note, 'Tu, qui, no');
  assert.deepEqual(g.nodes[1].log, g.nodes[2].log);
  assert.equal(g.nodes[2].log.join(' '), log.replace(/(?<![\p{L}])Tu(?![\p{L}])/gu, 'Anna'));
  g.rename(['Tu', 'Avversario']); assert.equal(JSON.stringify(g.toJSON()), same);
});
