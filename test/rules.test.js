// One test (at least) for every rule of docs/REGOLE.md that is not already covered in engine.test.js. The name starts with the rule number.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, deckOf, find, A, fails, give, hand, play } from './helpers.js';
import { newState, canPay, damageAgainst } from '../src/engine.js';
import { validateDeck } from '../src/deck.js';

const top = (s, slot) => db.get(s.instances[slot.cards.at(-1)]);
const nextTurns = (s, n) => { for (let i = 0; i < n; i++) s = A(s, { type: 'endTurn' }).state; return s; };

test('R3 · pescare per un effetto con il mazzo vuoto non fa perdere', () => {
  let s = play(deckOf([['Budew', 4]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'] });
  s.players[0].deck = [];
  s = A(s, { type: 'drawCards', player: 0, n: 3 }).state;
  assert.equal(s.phase, 'play');
});

test('R4 · vittoria contemporanea: spareggio, oppure vince chi vince in più modi', () => {
  const base = () => { const s = play(deckOf([['Budew', 1]]), deckOf([['Budew', 1]]), { active: ['Budew', 'Budew'] }); return nextTurns(s, 2); };
  // both Active Pokémon Knocked Out at once, no Bench: each wins one way → tiebreaker
  let s = base(); s.players[1].active.damage = 999;
  s = A(s, { type: 'damage', target: '0:active', amount: 30 }).state;
  assert.equal(s.phase, 'over'); assert.equal(s.winner, null); assert.match(s.reason, /spareggio/);
  // the same, but player 1 takes the last prize too: two ways against one
  let t = base(); t.players[1].active.damage = 999; t.players[0].prizes.splice(1);
  t = A(t, { type: 'damage', target: '0:active', amount: 30 }).state;
  assert.equal(t.winner, 0);
});

test('R5 · chi vince la moneta sceglie chi inizia', () => {
  let s = A(newState({ decks: [deckOf([['Budew', 4]]), deckOf([['Budew', 4]])], seed: 3 }), { type: 'start' }).state;
  assert.equal(s.first, s.coinWinner);
  s = A(s, { type: 'chooseFirst', player: 1 - s.coinWinner }).state;
  assert.equal(s.first, 1 - s.coinWinner);
});

test('R8 · mulligan: la mano viene mostrata e si ripesca finché esce un Pokémon Base; se nessuno ne ha, ricominciano entrambi', () => {
  let seenBoth = false, seenOne = false;
  for (let seed = 1; seed < 60 && !(seenBoth && seenOne); seed++) {
    const { state: s, log } = A(newState({ decks: [deckOf([['Budew', 1]]), deckOf([['Budew', 1]])], seed }), { type: 'start' });
    for (const P of s.players) { assert.equal(P.hand.length, 7); assert.ok(P.hand.some(i => db.get(s.instances[i]).name === 'Budew')); }
    if (log.some(l => /Nessuno dei due/.test(l))) seenBoth = true;
    if (log.some(l => /mulligan 1 · mostra /.test(l))) seenOne = true;
  }
  assert.ok(seenOne && seenBoth);
});

test('R9 · carte extra solo per i mulligan in più dell’avversario', () => {
  for (let seed = 1; seed < 40; seed++) {
    let s = A(newState({ decks: [deckOf([['Budew', 4]]), deckOf([['Budew', 1]])], seed }), { type: 'start' }).state;
    const extra = Math.max(0, s.players[1].mulligans - s.players[0].mulligans);
    if (!extra) { fails(s, { type: 'mulliganDraw', player: 0, n: 1 }, /Non ci sono carte extra/); continue; }
    const before = s.players[0].hand.length;
    s = A(s, { type: 'mulliganDraw', player: 0, n: 99 }).state;
    assert.equal(s.players[0].hand.length, before + extra);
    fails(s, { type: 'mulliganDraw', player: 0, n: 1 }, /Non ci sono carte extra/);
    return;
  }
  assert.fail('nessun seme con mulligan');
});

test('R12 · al massimo 5 Pokémon in panchina', () => {
  let s = play(deckOf([['Budew', 4], ['Dreepy', 4]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'], bench: [['Budew', 'Budew', 'Budew', 'Dreepy', 'Dreepy'], []] });
  fails(s, { type: 'bench', card: give(s, 0, 'Dreepy') }, /panchina è piena/);
});

test('R15 · evolvendo restano danni ed Energie, condizioni ed effetti degli attacchi finiscono', () => {
  let s = play(deckOf([['Dreepy', 4], ['Drakloak', 4]]), deckOf([['Budew', 4]]), { active: ['Dreepy', 'Budew'] });
  s = nextTurns(s, 2);
  s = A(s, { type: 'attachEnergy', card: give(s, 0, 'Psychic Energy'), target: '0:active' }).state;
  s = A(s, { type: 'damage', target: '0:active', amount: 20 }).state;
  s = A(s, { type: 'condition', target: '0:active', cond: 'poisoned' }).state;
  s = A(s, { type: 'condition', target: '0:active', cond: 'confused' }).state;
  s.players[0].active.fx = { noAttackOn: s.turn + 2 };   // an effect of an attack
  s = A(s, { type: 'evolve', card: give(s, 0, 'Drakloak'), target: '0:active' }).state;
  const a = s.players[0].active;
  assert.equal(a.damage, 20); assert.equal(a.energy.length, 1);
  assert.deepEqual([a.cond.rot, a.cond.poisoned], ['', false]);
  assert.deepEqual(a.fx, {}, 'gli effetti degli attacchi finiscono');
});

test('R20 · Stadio Leggendario: servono le due metà, in gioco contano come una carta', () => {
  const h1 = db.byPrint('DLR', 94), h2 = db.byPrint('DLR', 95);
  const d = deckOf([['Budew', 4]]); d.splice(10, 2, h1.id, h2.id);
  let s = play(d, deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'] });
  const i1 = Object.keys(s.instances).find(i => s.instances[i] === h1.id), i2 = Object.keys(s.instances).find(i => s.instances[i] === h2.id);
  for (const i of [i1, i2]) { const P = s.players[0]; for (const z of ['deck', 'prizes']) { const k = P[z].indexOf(i); if (k >= 0) { P[z].splice(k, 1); P.hand.push(i); } } }
  const only = structuredClone(s); only.players[0].hand = only.players[0].hand.filter(i => i !== i2); only.players[0].deck.push(i2);
  fails(only, { type: 'playTrainer', card: i1 }, /entrambe le metà/);
  s = A(s, { type: 'playTrainer', card: i1 }).state;
  assert.equal(s.stadium.card, i1); assert.equal(s.stadium.half, i2);
  assert.ok(!s.players[0].hand.includes(i2));
  s = A(s, { type: 'move', player: 0, card: i1, from: 'stadium', to: 'discard' }).state;
  assert.ok(s.players[0].discard.includes(i1) && s.players[0].discard.includes(i2));
});

test('R21 · un solo Oggetto Pokémon per Pokémon', () => {
  let s = play(deckOf([['Budew', 4], ['Maximum Belt', 1], ["Hero's Cape", 1]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'] });
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Maximum Belt'), target: '0:active' }).state;
  fails(s, { type: 'playTrainer', card: give(s, 0, "Hero's Cape"), target: '0:active' }, /ha già un Oggetto/);
});

test('R25 · dopo l’attacco si fanno solo i suoi effetti, poi il turno finisce', () => {
  let s = play(deckOf([['Budew', 4]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'] });
  s = nextTurns(s, 2);
  s = A(s, { type: 'attack', name: 'Itchy Pollen' }).state;          // cost: free
  fails(s, { type: 'attachEnergy', card: give(s, 0, 'Psychic Energy'), target: '0:active' }, /già attaccato/);
  fails(s, { type: 'bench', card: give(s, 0, 'Budew') }, /già attaccato/);
  s = A(s, { type: 'damage', target: '1:active', amount: 10 }).state; // an effect of the attack: allowed
  s = A(s, { type: 'endTurn' }).state;
  assert.equal(s.current, 1);
});

test('R26 · un attacco senza costo si può sempre usare', () => {
  const s = newState({ decks: [deckOf([]), deckOf([])], seed: 1 });
  assert.ok(canPay(s, db, [], ['Free']));
});

test('R27/R28 · danno base 0: niente debolezza; i segnalini danno ignorano debolezza e resistenza', () => {
  let s = play(deckOf([['Budew', 4]]), deckOf([["Lillie's Clefairy ex", 2]]), { active: ['Budew', "Lillie's Clefairy ex"] });
  const metal = { ...db.byName('Budew'), types: ['Metal'] }, fake = { get: id => id === 'M' ? metal : db.get(id) };
  const s2 = { ...s, instances: { ...s.instances, x: 'M' } }, att = { cards: ['x'] };
  assert.equal(damageAgainst(s2, fake, att, s.players[1].active, 0).dmg, 0);
  assert.equal(damageAgainst(s2, fake, att, s.players[1].active, 30).dmg, 60);
  s = nextTurns(s, 2);
  s = A(s, { type: 'damage', target: '1:active', amount: 30 }).state;
  assert.equal(s.players[1].active.damage, 30);
});

test('R29 · un Mega ex va KO: l’avversario prende 3 premi', () => {
  let s = play(deckOf([['Budew', 4]]), deckOf([['Mega Kangaskhan ex', 1], ['Budew', 3]]), { active: ['Budew', 'Mega Kangaskhan ex'], bench: [[], ['Budew']] });
  s = nextTurns(s, 2);
  s = A(s, { type: 'damage', target: '1:active', amount: 300 }).state;
  assert.equal(s.players[0].prizes.length, 3);
  assert.ok(find(s, 1, 'discard', 'Mega Kangaskhan ex'));
});

test('R30 · confuso: con croce niente attacco e 3 segnalini su sé stesso, con testa attacca', () => {
  const seen = new Set();
  for (let seed = 1; seed < 30 && seen.size < 2; seed++) {
    let s = play(deckOf([['Budew', 4]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'] });
    s.rng = seed; s = nextTurns(s, 2);
    s = A(s, { type: 'condition', target: '0:active', cond: 'confused' }).state;
    const r = A(s, { type: 'attack', name: 'Itchy Pollen' });
    if (r.log.some(l => /croce, l’attacco fallisce/.test(l))) { seen.add('croce'); assert.equal(r.state.players[0].active, null); assert.ok(find(r.state, 0, 'discard', 'Budew')); assert.equal(r.state.players[1].active.damage, 0); }   // Budew has 30 HP: 3 counters Knock it Out
    else { seen.add('testa'); assert.equal(r.state.players[1].active.damage, 10); }
  }
  assert.equal(seen.size, 2);
});

test('R33/R34 · controllo: veleno 1 segnalino e bruciatura 2, insieme sullo stesso Pokémon', () => {
  let s = play(deckOf([['Budew', 4]]), deckOf([["Lillie's Clefairy ex", 4]]), { active: ['Budew', "Lillie's Clefairy ex"] });
  s = A(s, { type: 'condition', target: '1:active', cond: 'poisoned' }).state;
  s = A(s, { type: 'condition', target: '1:active', cond: 'burned' }).state;
  s = A(s, { type: 'endTurn' }).state;
  assert.equal(s.players[1].active.damage, 30);
  assert.ok(s.players[1].active.cond.poisoned);
});

test('R35 · addormentato: non attacca né si ritira, prima o poi la moneta lo sveglia', () => {
  let s = play(deckOf([['Budew', 4]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'], bench: [['Budew'], []] });
  s = nextTurns(s, 2);
  s = A(s, { type: 'condition', target: '0:active', cond: 'asleep' }).state;
  fails(s, { type: 'attack', name: 'Itchy Pollen' }, /addormentato/);
  fails(s, { type: 'retreat', bench: 0, energies: [] }, /addormentato/);
  let woke = false;
  for (let i = 0; i < 20 && !woke; i++) { s = A(s, { type: 'endTurn' }).state; if (s.players[0].active.cond.rot === '') woke = true; }
  assert.ok(woke);
});

test('R36 · paralizzato dall’avversario: resta così per il proprio turno, guarisce alla fine di quel turno', () => {
  let s = play(deckOf([['Budew', 4]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'] });
  s = nextTurns(s, 1);                                                  // opponent's turn
  s = A(s, { type: 'condition', target: '0:active', cond: 'paralyzed' }).state;
  s = A(s, { type: 'endTurn' }).state;                                  // checkup after the opponent's turn: still paralyzed
  assert.equal(s.players[0].active.cond.rot, 'paralyzed');
  fails(s, { type: 'attack', name: 'Itchy Pollen' }, /paralizzato/);
  s = A(s, { type: 'endTurn' }).state;                                  // checkup after its owner's turn: recovers
  assert.equal(s.players[0].active.cond.rot, '');
});

test('R37 · addormentato, confuso e paralizzato si escludono: vale l’ultimo', () => {
  let s = play(deckOf([['Budew', 4]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'] });
  s = A(s, { type: 'condition', target: '1:active', cond: 'asleep' }).state;
  s = A(s, { type: 'condition', target: '1:active', cond: 'confused' }).state;
  assert.equal(s.players[1].active.cond.rot, 'confused');
});

test('R41 · al massimo una carta ACE SPEC', () => {
  const d = deckOf([['Budew', 4], ['Maximum Belt', 1], ['Prime Catcher', 1]]);
  assert.ok(validateDeck(d, db).some(p => /ACE SPEC/.test(p)));
});

// put a card (a print id) on a slot as its top card, made up from nothing
let uid = 0;
const make = (s, id) => { const i = 'r' + uid++; s.instances[i] = id; return i; };
const become = (s, sl, id) => { sl.cards = [make(s, id)]; return sl; };
const idOf = (name, what) => db.cardsNamed(name).find(c => [...c.abilities, ...c.attacks].some(x => x.name === what)).id;
const ready = () => nextTurns(play(deckOf([['Budew', 4]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'], bench: [['Budew'], ['Budew']] }), 2);

test('R32 · “fino a X” in un Allenatore: almeno 1 se si può (Eri, Tarragon, Gwynn, Rosa’s Encouragement)', () => {
  let s = nextTurns(play(deckOf([['Budew', 4], 'Eri']), deckOf([['Budew', 4], ['Ultra Ball', 4]]), { active: ['Budew', 'Budew'] }), 2);
  give(s, 1, 'Ultra Ball');
  s = A(s, { type: 'playTrainer', card: give(s, 0, 'Eri') }).state;
  assert.equal(s.pending.min, 1); assert.equal(s.pending.max, 2);
  fails(s, { type: 'choose', picks: [] });
});

test('R32 · “fino a X” in un attacco: anche 0 (Duskull, Come and Get You)', () => {
  let s = ready(); become(s, s.players[0].active, idOf('Duskull', 'Come and Get You'));
  s.players[0].discard.push(make(s, idOf('Duskull', 'Come and Get You')));
  s = A(s, { type: 'attack', name: 'Come and Get You', force: true }).state;
  assert.equal(s.pending.min, 0);
});

test('R39 · veleno più forte dall’attacco: Team Rocket’s Nidoking ex mette 8 segnalini nel controllo, Pecharunt 5 in più', () => {
  let t = ready(); become(t, t.players[1].active, idOf('Mega Kangaskhan ex', 'Rapid-Fire Combo'));
  become(t, t.players[0].active, idOf('Crobat', 'Poison Fang'));
  t = A(t, { type: 'attack', name: 'Poison Fang', force: true }).state; t = A(t, { type: 'endTurn' }).state;
  assert.equal(t.players[1].active.damage, 120 + 20, 'Crobat: 2 segnalini invece di 1');
  let u = ready(); become(u, u.players[1].active, idOf('Mega Kangaskhan ex', 'Rapid-Fire Combo'));
  become(u, u.players[0].active, idOf("Team Rocket's Nidoking ex", 'Tainted Horn'));
  u = A(u, { type: 'attack', name: 'Tainted Horn', force: true }).state; u = A(u, { type: 'endTurn' }).state;
  assert.equal(u.players[1].active.damage, 100 + 80);
  // a new Poison replaces the stronger one
  u = A(u, { type: 'condition', target: '1:active', cond: 'poisoned' }).state;
  assert.equal(u.players[1].active.cond.poisonN, undefined);
  let v = ready(); become(v, v.players[1].active, idOf('Mega Kangaskhan ex', 'Rapid-Fire Combo'));
  become(v, v.players[0].active, idOf('Pecharunt', 'Toxic Subjugation'));
  v = A(v, { type: 'condition', target: '1:active', cond: 'poisoned' }).state; v.players[1].active.cond.poisonN = 4;
  v = A(v, { type: 'endTurn' }).state;
  assert.equal(v.players[1].active.damage, 90, 'Ariados 4 + Toxic Subjugation 5');
});

test('R39 · Perilous Jungle: 2 segnalini in più ai Pokémon avvelenati non Oscurità', () => {
  let s = ready(); s.stadium = { card: make(s, db.byName('Perilous Jungle').id), owner: 0 }; become(s, s.players[1].active, idOf('Mega Kangaskhan ex', 'Rapid-Fire Combo'));
  s = A(s, { type: 'condition', target: '1:active', cond: 'poisoned' }).state;
  s = A(s, { type: 'endTurn' }).state;
  assert.equal(s.players[1].active.damage, 30);
});

test('R39 · Magmortar Magma Surge: 3 segnalini in più ai Pokémon bruciati dell’avversario', () => {
  let s = ready(); become(s, s.players[0].bench[0], idOf('Magmortar', 'Magma Surge')); become(s, s.players[1].active, idOf('Mega Kangaskhan ex', 'Rapid-Fire Combo'));
  s = A(s, { type: 'condition', target: '1:active', cond: 'burned' }).state;
  s = A(s, { type: 'endTurn' }).state;
  assert.equal(s.players[1].active.damage, 50);
});

test('R39 · Team Rocket’s Tyranitar Sand Stream: dall’attivo, 2 segnalini a ogni Pokémon Base dell’avversario', () => {
  let s = ready(); become(s, s.players[0].active, idOf("Team Rocket's Tyranitar", 'Sand Stream'));
  s = A(s, { type: 'endTurn' }).state;
  assert.equal(s.players[1].active.damage, 20); assert.equal(s.players[1].bench[0].damage, 20); assert.equal(s.players[0].bench[0].damage, 0);
});

test('R39 · Snorlax Good Sleep: se resta addormentato nel controllo cura tutti i danni', () => {
  for (let k = 0; k < 6; k++) {
    let s = ready(); s.seed = k * 7919 + 1; become(s, s.players[1].active, idOf('Snorlax', 'Good Sleep')); s.players[1].active.damage = 60;
    s = A(s, { type: 'condition', target: '1:active', cond: 'asleep' }).state;
    s = A(s, { type: 'endTurn' }).state;
    const a = s.players[1].active;
    assert.ok(a.cond.rot === 'asleep' ? a.damage === 0 : a.damage === 60);
  }
});
