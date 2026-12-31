import test from 'node:test';
import assert from 'node:assert/strict';
import { turnRecap } from '../src/recap.js';

// a small hand-made history: only what the recap reads (nodes with action and log, a state for each)
const P = (name, active, bench = []) => ({ name, active, bench });
const sl = (uid, damage = 0, ...more) => ({ cards: [uid, ...more], damage });
const name = id => id.replace(/\d+$/, '');
function game(steps) {
  const nodes = [{ id: 0, parent: null, log: [] }], st = [steps[0].s];
  steps.slice(1).forEach((x, i) => { nodes.push({ id: i + 1, parent: i, action: x.a, log: x.l || [] }); st.push(x.s); });
  return { nodes, cursor: nodes.length - 1, stateAt: i => st[i], get state() { return st[this.cursor]; } };
}
const S = (current, turn, me, bot, phase = 'play') => ({ phase, current, turn, players: [me, bot] });

test('il riassunto dice attacco, danni, KO, carte giocate e campo', () => {
  const me0 = P('Tu', sl('Budew1'), [sl('Zorua2')]), bot0 = P('Blu', sl('Dreepy3'));
  const bot1 = P('Blu', sl('Dreepy3', 0, 'Dragapult ex4'));
  const g = game([{ s: S(1, 4, me0, bot0) },
    { a: { type: 'playTrainer', card: 'Poké Pad5' }, s: S(1, 4, me0, bot0) }, { a: { type: 'playTrainer', card: 'Poké Pad6' }, s: S(1, 4, me0, bot0) },
    { a: { type: 'evolve', card: 'Dragapult ex4', target: '1:active' }, s: S(1, 4, me0, bot1) },
    { a: { type: 'attachEnergy', card: 'Fire Energy7', target: '1:active' }, s: S(1, 4, me0, bot1) },
    { a: { type: 'attack', name: 'Phantom Dive' }, l: ['Blu: Dragapult ex usa Phantom Dive', '200 danni a Budew', 'Budew di Tu va KO: Blu prende 1 premio'], s: S(1, 4, P('Tu', null, [sl('Zorua2', 60)]), bot1) },
    { a: { type: 'promote', player: 0, bench: 0 }, s: S(1, 4, P('Tu', sl('Zorua2', 60)), bot1) },
    { a: { type: 'endTurn' }, s: S(0, 5, P('Tu', sl('Zorua2', 60)), bot1) }]);
  const r = turnRecap(g, 0, name);
  assert.deepEqual(r.attacks.map(({ by, name, dmg, to, ko, prizes }) => ({ by, name, dmg, to, ko, prizes })), [{ by: 'Dragapult ex', name: 'Phantom Dive', dmg: 200, to: 'Budew', ko: true, prizes: 1 }]);
  assert.deepEqual([r.cards, r.evolve, r.energy, r.kos, r.other], [['2 Poké Pad'], ['Dragapult ex'], ['Dragapult ex'], [], [{ name: 'Zorua', dmg: 60 }]]);
  assert.equal(r.ids.length, 7); assert.equal(r.turn, 4);
});

test('un turno senza attacco, e gli effetti che valgono per te', () => {
  const me = P('Tu', sl('Budew1')), bot = P('Blu', sl('Dreepy3'));
  const g = game([{ s: S(1, 2, me, bot) }, { a: { type: 'playTrainer', card: 'Judge5' }, l: ['Blu gioca Judge (Aiuto)', 'Tu rimescola la mano (3 carte) nel mazzo'], s: S(1, 2, me, bot) }, { a: { type: 'endTurn' }, l: ['Turno 3 · Tu pesca 1 carta'], s: S(0, 3, me, bot) }]);
  const r = turnRecap(g, 0, name);
  assert.deepEqual([r.attacks, r.notes], [[], ['Tu rimescola la mano (3 carte) nel mazzo']]);
});

test('niente riassunto dopo una mossa tua, nel turno dell’altro o senza un suo turno prima', () => {
  const me = P('Tu', sl('Budew1')), bot = P('Blu', sl('Dreepy3'));
  const end = { a: { type: 'endTurn' }, s: S(0, 3, me, bot) };
  assert.equal(turnRecap(game([{ s: S(1, 2, me, bot) }, end, { a: { type: 'attachEnergy', card: 'x1', target: '0:active' }, s: S(0, 3, me, bot) }]), 0, name), null);
  assert.equal(turnRecap(game([{ s: S(1, 2, me, bot) }, { a: { type: 'bench', card: 'x1' }, s: S(1, 2, me, bot) }]), 0, name), null);
  assert.equal(turnRecap(game([{ s: S(0, 0, me, bot, 'setup') }, { a: { type: 'ready' }, s: S(0, 1, me, bot) }]), 0, name), null);
});

test('un attacco che ne copia un altro fa i danni dopo la scelta', () => {
  const bot = P('Blu', sl('Zoroark3')), me = P('Tu', sl('Budew1'), [sl('Zorua2')]);
  const g = game([{ s: S(1, 4, me, bot) }, { a: { type: 'attack', name: 'Night Joker' }, l: ['Blu: Zoroark usa Night Joker'], s: S(1, 4, me, bot) },
    { a: { type: 'choose', picks: ['x'] }, l: ['250 danni a Budew (debolezza ×2)', 'Budew di Tu va KO: Blu prende 1 premio'], s: S(1, 4, P('Tu', null, [sl('Zorua2')]), bot) }, { a: { type: 'endTurn' }, s: S(0, 5, P('Tu', sl('Zorua2')), bot) }]);
  const r = turnRecap(g, 0, name);
  assert.deepEqual([r.attacks[0].dmg, r.attacks[0].ko, r.kos], [250, true, []]);
});

// the trainers of the Base level have two words in the name: “Prof. Oak”, “Prof. Elm”…
test('i KO si leggono anche con un nome di due parole, i tuoi e i suoi', () => {
  for (const bot of ['Prof. Oak', 'Blu', 'Lt. Surge (2)']) {
    const me = P('Tu', sl('Budew1'), [sl('Zorua2')]), it = P(bot, sl('Dreepy3'), [sl('Munkidori4')]);
    const g = game([{ s: S(1, 4, me, it) },
      { a: { type: 'attack', name: 'Bite' }, l: [`${bot}: Dreepy usa Bite`, '40 danni a Budew', `Budew di Tu va KO: ${bot} prende 1 premio`, `N's Zorua di ${bot} va KO: Tu prende 2 premi`], s: S(1, 4, P('Tu', null, [sl('Zorua2')]), it) },
      { a: { type: 'endTurn' }, s: S(0, 5, P('Tu', sl('Zorua2')), it) }]);
    const r = turnRecap(g, 0, name);
    assert.deepEqual([r.attacks[0].ko, r.attacks[0].prizes, r.kos], [true, 1, [{ name: "N's Zorua", mine: false, prizes: 2 }]], bot);
  }
});

test('un effetto su un Pokémon appena andato KO non si dice, gli altri sì', () => {
  const me = P('Tu', sl('Budew1'), [sl('Zorua2')]), it = P('Blu', sl('Ogerpon3')), item = 'Nel prossimo turno Tu non può giocare carte Strumento dalla mano', stay = 'Nel prossimo turno Budew non può ritirarsi';
  const run = ko => turnRecap(game([{ s: S(1, 4, me, it) },
    { a: { type: 'attack', name: 'Sob' }, l: ['20 danni a Budew', stay, item, ...(ko ? ['Budew di Tu va KO: Blu prende 1 premio'] : [])], s: S(1, 4, ko ? P('Tu', null, [sl('Zorua2')]) : me, it) },
    { a: { type: 'endTurn' }, s: S(0, 5, ko ? P('Tu', sl('Zorua2')) : me, it) }]), 0, name).notes;
  assert.deepEqual(run(true), [item]); assert.deepEqual(run(false), [stay, item]);
});
