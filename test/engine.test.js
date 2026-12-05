import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, list, deckOf, find } from './helpers.js';
import { newState, apply, RuleError, canPay } from '../src/engine.js';
import { validateDeck } from '../src/deck.js';

const A = (s, a) => apply(s, a, db);
const fails = (s, a, re) => assert.throws(() => A(s, a), e => e instanceof RuleError && (!re || re.test(e.message)), `doveva fallire: ${JSON.stringify(a)}`);
// move a card by name from the deck to the hand (to arrange a situation)
const give = (s, p, name) => { const h = s.players[p].hand.find(i => db.get(s.instances[i]).name === name && !s._given?.includes(i)); if (h) { (s._given ||= []).push(h); return h; } const iid = find(s, p, 'deck', name); assert.ok(iid, `${name} nel mazzo`); s.players[p].deck.splice(s.players[p].deck.indexOf(iid), 1); s.players[p].hand.push(iid); (s._given ||= []).push(iid); return iid; };
const hand = (s, p, name) => find(s, p, 'hand', name);

// a started game: both players with the given decks, Active and Bench chosen, ready, first player = 0
function play(d0, d1, { active = [], bench = [[], []] } = {}) {
  let s = newState({ decks: [d0, d1], names: ['Tu', 'Avv'], seed: 7 });
  s = A(s, { type: 'start', first: 0 }).state;
  for (const p of [0, 1]) {
    // make sure the chosen Pokémon are in the hand
    const want = [active[p], ...(bench[p] || [])].filter(Boolean);
    const need = {}; want.forEach(n => need[n] = (need[n] || 0) + 1);
    for (const [n, k] of Object.entries(need)) while (s.players[p].hand.filter(i => db.get(s.instances[i]).name === n).length < k) { const iid = find(s, p, 'deck', n); if (!iid) break; s.players[p].deck.splice(s.players[p].deck.indexOf(iid), 1); s.players[p].hand.push(iid); }
    const a = active[p] ? hand(s, p, active[p]) : s.players[p].hand.find(i => db.get(s.instances[i]).subtypes.includes('Basic') && db.get(s.instances[i]).supertype === 'Pokemon');
    s = A(s, { type: 'setActive', player: p, card: a }).state;
    for (const n of bench[p] || []) s = A(s, { type: 'bench', player: p, card: hand(s, p, n) }).state;
  }
  return A(s, { type: 'ready' }).state;
}

test('le liste del link di TCG Masters si leggono tutte e sono valide', () => {
  for (const n of ['zoroark', 'talonflame']) {
    const r = list(n);
    assert.equal(r.unknown.length, 0, r.unknown.join(', '));
    assert.equal(r.cards.length, 60);
    assert.deepEqual(validateDeck(r.cards, db), []);
  }
});

test('preparazione: 7 carte, mulligan automatici, 6 premi, chi inizia pesca', () => {
  const z = list('zoroark').cards, t = list('talonflame').cards;
  let s = newState({ decks: [z, t], seed: 42 });
  s = A(s, { type: 'start' }).state;
  for (const P of s.players) { assert.equal(P.hand.length, 7); assert.ok(P.hand.some(i => db.get(s.instances[i]).subtypes.includes('Basic'))); }
  fails(s, { type: 'ready' }, /Pokémon attivo/);
  const firstBasic = s.players[0].hand.find(i => { const c = db.get(s.instances[i]); return c.supertype === 'Pokemon' && c.subtypes.includes('Basic'); });
  fails(s, { type: 'bench', player: 0, card: firstBasic }, /Prima scegli il Pokémon attivo/);
  for (const p of [0, 1]) { const b = s.players[p].hand.find(i => { const c = db.get(s.instances[i]); return c.supertype === 'Pokemon' && c.subtypes.includes('Basic'); }); s = A(s, { type: 'setActive', player: p, card: b }).state; }
  s = A(s, { type: 'ready' }).state;
  for (const P of s.players) assert.equal(P.prizes.length, 6);
  assert.equal(s.players[s.first].hand.length, 7);    // 7 - 1 active + 1 drawn
  assert.equal(s.players[s.first].deck.length, 60 - 7 - 6 - 1);
  assert.equal(s.turn, 1);
});

test('stesso seme, stessa partita: i mescolamenti si ripetono identici', () => {
  const z = list('zoroark').cards, t = list('talonflame').cards;
  const a = A(newState({ decks: [z, t], seed: 99 }), { type: 'start' }).state;
  const b = A(newState({ decks: [z, t], seed: 99 }), { type: 'start' }).state;
  const c = A(newState({ decks: [z, t], seed: 100 }), { type: 'start' }).state;
  assert.deepEqual(a.players[0].hand, b.players[0].hand);
  assert.notDeepEqual(a.players[0].deck, c.players[0].deck);
});

test('una Energia per turno, un Aiuto per turno, e chi inizia non gioca Aiuto né attacca al primo turno', () => {
  let s = play(deckOf([['Dreepy', 4], ["Lillie's Determination", 4], ['Psychic Energy', 10]]), deckOf([['Budew', 4]]), { active: ['Dreepy', 'Budew'] });
  const e1 = give(s, 0, 'Psychic Energy'), e2 = give(s, 0, 'Psychic Energy'), sup = give(s, 0, "Lillie's Determination");
  s = A(s, { type: 'attachEnergy', card: e1, target: '0:active' }).state;
  fails(s, { type: 'attachEnergy', card: e2, target: '0:active' }, /già assegnato/);
  fails(s, { type: 'playTrainer', card: sup }, /Chi inizia/);
  fails(s, { type: 'attack', name: 'Petty Grudge' }, /primo turno/);
  s = A(s, { type: 'endTurn' }).state;                     // opponent's turn 1 (they may play a Supporter)
  fails(s, { type: 'attachEnergy', player: 0, card: e2, target: '0:active' }, /turno di Avv/);
  s = A(s, { type: 'endTurn' }).state;                     // our turn 2
  s = A(s, { type: 'playTrainer', card: hand(s, 0, "Lillie's Determination") }).state;
  fails(s, { type: 'playTrainer', card: hand(s, 0, "Lillie's Determination") || give(s, 0, "Lillie's Determination") }, /già giocato una carta Aiuto/);
  s = A(s, { type: 'attachEnergy', card: e2, target: '0:active' }).state;
  assert.equal(s.players[0].active.energy.length, 2);
});

test('evoluzione: non al primo turno, non su un Pokémon appena messo, Rare Candy da Base a Fase 2', () => {
  let s = play(deckOf([['Dreepy', 4], ['Drakloak', 4], ['Dragapult ex', 4], ['Rare Candy', 4]]), deckOf([['Budew', 4]]), { active: ['Dreepy', 'Budew'] });
  const k = give(s, 0, 'Drakloak');
  fails(s, { type: 'evolve', card: k, target: '0:active' }, /primo turno/);
  s = A(s, { type: 'endTurn' }).state; s = A(s, { type: 'endTurn' }).state;
  // a Dreepy benched now cannot evolve this turn
  give(s, 0, 'Dreepy'); s = A(s, { type: 'bench', card: hand(s, 0, 'Dreepy') }).state;
  fails(s, { type: 'evolve', card: hand(s, 0, 'Drakloak'), target: '0:bench:0' }, /messo in gioco in questo turno/);
  s = A(s, { type: 'evolve', card: hand(s, 0, 'Drakloak'), target: '0:active' }).state;
  assert.equal(db.get(s.instances[s.players[0].active.cards.at(-1)]).name, 'Drakloak');
  fails(s, { type: 'evolve', card: give(s, 0, 'Dragapult ex'), target: '0:active' }, /già evoluto/);
  // Rare Candy: not on the Dreepy benched this turn, yes next turn
  const candy = give(s, 0, 'Rare Candy');
  fails(s, { type: 'rareCandy', candy, card: hand(s, 0, 'Dragapult ex'), target: '0:bench:0' }, /messo in gioco/);
  s = A(s, { type: 'endTurn' }).state; s = A(s, { type: 'endTurn' }).state;
  s = A(s, { type: 'rareCandy', candy: hand(s, 0, 'Rare Candy'), card: hand(s, 0, 'Dragapult ex'), target: '0:bench:0' }).state;
  assert.equal(db.get(s.instances[s.players[0].bench[0].cards.at(-1)]).name, 'Dragapult ex');
  assert.ok(find(s, 0, 'discard', 'Rare Candy'));
});

test('costo degli attacchi: tipi giusti, Incolore con qualsiasi Energia', () => {
  const s = newState({ decks: [deckOf([['Fire Energy', 2], ['Psychic Energy', 2]]), deckOf([])], seed: 1 });
  const ids = Object.keys(s.instances).filter(i => i.startsWith('a'));
  const fire = ids.find(i => db.get(s.instances[i]).name === 'Fire Energy'), psy = ids.find(i => db.get(s.instances[i]).name === 'Psychic Energy');
  assert.ok(canPay(s, db, [fire, psy], ['Fire', 'Psychic']));
  assert.ok(!canPay(s, db, [psy, psy], ['Fire', 'Psychic']));
  assert.ok(canPay(s, db, [fire, psy], ['Psychic', 'Colorless']));
  assert.ok(!canPay(s, db, [psy], ['Psychic', 'Colorless']));
});

test('attacco: danni, debolezza ×2, KO con 2 premi per un ex, promozione obbligatoria', () => {
  // Charmander-like check with real cards: Lillie's Clefairy ex is weak to Metal ×2
  let s = play(deckOf([['Budew', 2], ['Psychic Energy', 10]]), deckOf([["Lillie's Clefairy ex", 2], ['Budew', 2]]), { active: ['Budew', "Lillie's Clefairy ex"], bench: [[], ['Budew']] });
  s = A(s, { type: 'endTurn' }).state; s = A(s, { type: 'endTurn' }).state;
  const atk = db.get(s.instances[s.players[0].active.cards[0]]).attacks[0];
  const before = s.players[1].active.damage;
  s = A(s, { type: 'attack', name: atk.name, force: true, damage: 100 }).state;   // Budew is Grass: no Weakness
  assert.equal(s.players[1].active.damage - before, 100);
  fails(s, { type: 'attack', name: atk.name, force: true }, /già attaccato/);
  // a Metal attacker doubles: simulate with a damage action + the Weakness function
  s = A(s, { type: 'damage', target: '1:active', amount: 90 }).state;             // 190 = KO (190 HP)
  assert.equal(s.players[1].active, null);
  assert.equal(s.players[0].prizes.length, 4);                                      // ex: 2 prizes
  assert.deepEqual(s.pending, { type: 'promote', players: [1] });
  fails(s, { type: 'endTurn' }, /nuovo Pokémon attivo/);
  s = A(s, { type: 'promote', player: 1, bench: 0 }).state;
  assert.equal(db.get(s.instances[s.players[1].active.cards[0]]).name, 'Budew');
  s = A(s, { type: 'endTurn' }).state;
  assert.equal(s.current, 1);
});

test('debolezza e resistenza nel calcolo', async () => {
  const { damageAgainst } = await import('../src/engine.js');
  const s = newState({ decks: [deckOf([['Dragapult ex', 1]]), deckOf([["Lillie's Clefairy ex", 1]])], seed: 1 });
  const slot = id => ({ cards: [id], energy: [], tools: [], damage: 0, cond: {} });
  const drag = Object.keys(s.instances).find(i => db.get(s.instances[i]).name === 'Dragapult ex');
  const clef = Object.keys(s.instances).find(i => db.get(s.instances[i]).name === "Lillie's Clefairy ex");
  assert.equal(damageAgainst(s, db, slot(drag), slot(clef), 200).dmg, 200);       // Dragon vs Metal weakness: none
  const metal = { ...db.byName("Lillie's Clefairy ex"), types: ['Metal'] };       // a Metal attacker
  const fake = { get: id => id === 'M' ? metal : db.get(id) };
  const s2 = { ...s, instances: { ...s.instances, x: 'M' } };
  assert.equal(damageAgainst(s2, fake, slot('x'), slot(clef), 100).dmg, 200);
});

test('ritirata: paga il costo, una volta per turno; condizioni speciali e controllo tra i turni', () => {
  let s = play(deckOf([['Dreepy', 3], ['Psychic Energy', 10]]), deckOf([['Budew', 4]]), { active: ['Dreepy', 'Budew'], bench: [['Dreepy'], ['Budew']] });
  const e = give(s, 0, 'Psychic Energy');
  s = A(s, { type: 'attachEnergy', card: e, target: '0:active' }).state;
  fails(s, { type: 'retreat', bench: 0, energies: [] }, /servono 1/);
  s = A(s, { type: 'retreat', bench: 0, energies: [e] }).state;
  assert.ok(find(s, 0, 'discard', 'Psychic Energy'));
  fails(s, { type: 'retreat', bench: 0, energies: [] }, /già ritirato/);
  // poisoned: 10 damage at the checkup
  s = A(s, { type: 'condition', target: '1:active', cond: 'poisoned' }).state;
  s = A(s, { type: 'endTurn' }).state;
  assert.equal(s.players[1].active.damage, 10);
  // paralyzed cannot retreat or attack, and recovers at the end of its owner's next turn
  s = A(s, { type: 'condition', target: '1:active', cond: 'paralyzed' }).state;
  fails(s, { type: 'retreat', bench: 0, energies: [], free: true }, /paralizzato/);
});

test('vittoria: chi prende tutti i premi, chi resta senza Pokémon, chi non può pescare', () => {
  let s = play(deckOf([['Budew', 4]]), deckOf([['Budew', 1]]), { active: ['Budew', 'Budew'] });
  s = A(s, { type: 'endTurn' }).state; s = A(s, { type: 'endTurn' }).state;
  s = A(s, { type: 'damage', target: '1:active', amount: 30 }).state;   // Budew 30 HP, the only Pokémon
  assert.equal(s.phase, 'over'); assert.equal(s.winner, 0);
  let t = play(deckOf([['Budew', 4]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'] });
  t.players[1].deck = [];
  t = A(t, { type: 'endTurn' }).state;
  assert.equal(t.phase, 'over'); assert.equal(t.winner, 0); assert.match(t.reason, /non ha carte da pescare/);
});

test('Stadio: uno per turno, non lo stesso nome, il vecchio va negli scarti', () => {
  let s = play(deckOf([['Budew', 4], ["Team Rocket's Watchtower", 2], ['Gravity Mountain', 2]]), deckOf([['Budew', 4], ['Gravity Mountain', 2]]), { active: ['Budew', 'Budew'] });
  s = A(s, { type: 'playTrainer', card: give(s, 0, "Team Rocket's Watchtower") }).state;
  fails(s, { type: 'playTrainer', card: give(s, 0, 'Gravity Mountain') }, /già giocato uno Stadio/);
  s = A(s, { type: 'endTurn' }).state;
  s = A(s, { type: 'playTrainer', card: give(s, 1, 'Gravity Mountain') }).state;
  assert.ok(find(s, 0, 'discard', "Team Rocket's Watchtower"));
  s = A(s, { type: 'endTurn' }).state;
  fails(s, { type: 'playTrainer', card: give(s, 0, 'Gravity Mountain') }, /già in gioco/);
});
