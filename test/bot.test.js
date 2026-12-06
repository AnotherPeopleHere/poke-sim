import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { db, list } from './helpers.js';
import { parseList } from '../src/deck.js';
import { Game } from '../src/game.js';
import { botMove } from '../src/bot.js';

// a whole game with the bot on both sides: every move it makes is legal and the game ends
function play(a, b, seed, opts = {}) {
  const g = new Game(db, { decks: [a, b], names: ['A', 'B'], seed }), mem = [{}, {}];
  g.do({ type: 'start' });
  let steps = 0;
  while (g.state.phase === 'setup' && steps++ < 60) {
    const p = [0, 1].find(p => botMove(structuredClone(g.state), db, p, structuredClone(mem[p])));
    if (p == null) { g.do({ type: 'ready' }); continue; }
    const m = botMove(g.state, db, p, mem[p], opts);
    const r = g.try(m); assert.ok(r.ok, `rifiutata ${JSON.stringify(m)}: ${r.error}`);
  }
  while (g.state.phase === 'play' && steps++ < 5000) {
    const s = g.state, p = s.pending ? (s.pending.type === 'choice' ? s.pending.player : s.pending.players[0]) : s.current;
    const m = botMove(s, db, p, mem[p], opts); assert.ok(m, 'nessuna mossa');
    const r = g.try(m); assert.ok(r.ok, `turno ${s.turn}: rifiutata ${JSON.stringify(m)}: ${r.error}`);
  }
  return g.state;
}

test('bot contro bot: le partite finiscono, senza mosse rifiutate', () => {
  const z = list('zoroark').cards, t = list('talonflame').cards;
  for (let seed = 1; seed <= 6; seed++) {
    const s = play(seed % 2 ? z : t, seed % 2 ? t : z, seed);
    assert.equal(s.phase, 'over', `seed ${seed}: turno ${s.turn}`);
  }
});

// the meta lists of Poke Report, when the two repositories are side by side
const META = new URL('../../poke-report/data/arch_lists.json', import.meta.url);
test('bot contro bot con i mazzi del meta', { skip: !existsSync(META) && 'arch_lists.json non trovato' }, () => {
  const decks = JSON.parse(readFileSync(META)).decks.map(d => parseList(d.list, db).cards).filter(c => c.length === 60);
  for (let g = 0; g < 24; g++) {
    const s = play(decks[(g * 7) % decks.length], decks[(g * 13 + 3) % decks.length], 500 + g, g % 3 ? { level: 1 } : {});
    assert.equal(s.phase, 'over', `partita ${g}: turno ${s.turn}`);
  }
});

test('il bot non sbircia: la mano dell’avversario e l’ordine del mazzo non cambiano la sua mossa', () => {
  const g = new Game(db, { decks: [list('zoroark').cards, list('talonflame').cards], names: ['A', 'B'], seed: 9 }), mem = [{}, {}];
  g.do({ type: 'start' });
  while (g.state.phase === 'setup') { const p = [0, 1].find(p => botMove(structuredClone(g.state), db, p, structuredClone(mem[p]))); if (p == null) g.do({ type: 'ready' }); else g.do(botMove(g.state, db, p, mem[p])); }
  let checked = 0;
  for (let k = 0; k < 120 && g.state.phase === 'play'; k++) {
    const s = g.state, p = s.pending ? (s.pending.type === 'choice' ? s.pending.player : s.pending.players[0]) : s.current, o = 1 - p;
    const m = botMove(s, db, p, structuredClone(mem[p]));
    if (!s.pending) {
      // the same position, but the opponent holds other cards and the decks are in another order
      const t = structuredClone(s), O = t.players[o], pool = [...O.hand, ...O.deck, ...O.prizes];
      const ids = pool.map(i => t.instances[i]).reverse(); pool.forEach((i, n) => { t.instances[i] = ids[n]; });
      t.players[p].deck.reverse(); t.players[p].prizes.reverse();
      assert.deepEqual(botMove(t, db, p, structuredClone(mem[p])), m, `turno ${s.turn}`);
      checked++;
    }
    g.do(botMove(s, db, p, mem[p]));
  }
  assert.ok(checked > 20);
});
