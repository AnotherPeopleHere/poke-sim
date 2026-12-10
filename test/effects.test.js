// The automatic effects of effects.js, card by card: play it, answer its choices, check the result.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, deckOf, find, A, fails, give, hand, play } from './helpers.js';

const nameOf = (s, i) => db.get(s.instances[i]).name;
const names = (s, ids) => ids.map(i => nameOf(s, i));
const ready = (d0, d1 = deckOf([['Budew', 4]]), opts = { active: ['Budew', 'Budew'] }) => { let s = play(d0, d1, opts); s = A(s, { type: 'endTurn' }).state; return A(s, { type: 'endTurn' }).state; };
const inHandOrGive = (s, name) => hand(s, 0, name) || give(s, 0, name);
const playT = (s, name, extra = {}) => A(s, { type: 'playTrainer', card: inHandOrGive(s, name), ...extra }).state;
const choose = (s, picks) => A(s, { type: 'choose', picks }).state;
const opts = s => s.pending.options;
const pickNamed = (s, n) => opts(s).find(i => nameOf(s, i) === n);

test('Lillie’s Determination: mano nel mazzo, poi 6 carte (8 con tutti e 6 i premi)', () => {
  let s = ready(deckOf([['Budew', 4], ["Lillie's Determination", 2]]));
  s = playT(s, "Lillie's Determination");
  assert.equal(s.players[0].hand.length, 8);
  s.players[0].prizes.splice(0, 1);
  s.players[0].used.supporter = false;
  s = playT(s, "Lillie's Determination");
  assert.equal(s.players[0].hand.length, 6);
});

test('Ultra Ball: si gioca solo scartando 2 altre carte, poi cerca un Pokémon e rimescola', () => {
  let s = ready(deckOf([['Budew', 4], ['Ultra Ball', 2], ['Dragapult ex', 1]]));
  s.players[0].hand = []; const ub = give(s, 0, 'Ultra Ball'); give(s, 0, 'Psychic Energy');
  fails(s, { type: 'playTrainer', card: ub }, /scartare 2 altre carte/);
  give(s, 0, 'Psychic Energy');
  s = A(s, { type: 'playTrainer', card: ub }).state;
  assert.equal(s.pending.type, 'choice'); assert.equal(s.pending.min, 2);
  fails(s, { type: 'endTurn' }, /completa l’effetto/);
  fails(s, { type: 'choose', picks: opts(s).slice(0, 1) }, /Scegli 2/);
  s = choose(s, opts(s).slice(0, 2));
  assert.ok(opts(s).every(i => db.get(s.instances[i]).supertype === 'Pokemon'));
  s = choose(s, [pickNamed(s, 'Dragapult ex')]);
  assert.equal(s.pending, null); assert.equal(s.effect, null);
  assert.deepEqual(names(s, s.players[0].hand), ['Dragapult ex']);
  assert.equal(s.players[0].discard.length, 3);
});

test('Poké Pad: solo Pokémon senza Regola', () => {
  let s = ready(deckOf([['Budew', 4], ['Poké Pad', 1], ['Dragapult ex', 2], ['Dreepy', 2]]));
  s = playT(s, 'Poké Pad');
  assert.ok(names(s, opts(s)).every(n => n !== 'Dragapult ex'));
  s = choose(s, [pickNamed(s, 'Dreepy')]);
  assert.ok(hand(s, 0, 'Dreepy'));
});

test('Boss’s Orders e Prime Catcher: il Pokémon scelto della panchina avversaria va in attivo', () => {
  const opp = deckOf([['Budew', 2], ['Dreepy', 2]]);
  let s = ready(deckOf([['Budew', 4], ["Boss's Orders", 1], ['Prime Catcher', 1]]), opp, { active: ['Budew', 'Budew'], bench: [['Budew'], ['Dreepy']] });
  s = playT(s, "Boss's Orders");
  s = choose(s, ['1:bench:0']);
  assert.equal(nameOf(s, s.players[1].active.cards[0]), 'Dreepy');
  s = playT(s, 'Prime Catcher');
  s = choose(s, ['1:bench:0']);
  s = choose(s, ['0:bench:0']);
  assert.equal(nameOf(s, s.players[1].active.cards[0]), 'Budew');
  assert.equal(nameOf(s, s.players[0].active.cards[0]), 'Budew');
  let t = ready(deckOf([['Budew', 4], ["Boss's Orders", 1]]));
  fails(t, { type: 'playTrainer', card: inHandOrGive(t, "Boss's Orders") }, /non ha Pokémon in panchina/);
});

test('Buddy-Buddy Poffin: fino a 2 Pokémon Base con 70 PS o meno, direttamente in panchina', () => {
  let s = ready(deckOf([['Budew', 4], ['Buddy-Buddy Poffin', 1], ['Dreepy', 2], ['Fezandipiti ex', 2]]));
  s = playT(s, 'Buddy-Buddy Poffin');
  assert.ok(names(s, opts(s)).every(n => n !== 'Fezandipiti ex'));
  assert.equal(s.pending.max, 2);
  const want = opts(s).slice(0, 2);
  s = choose(s, want);
  assert.deepEqual(s.players[0].bench.map(b => b.cards[0]), want);
  assert.ok(s.players[0].bench.every(b => db.get(s.instances[b.cards[0]]).hp <= 70));
});

test('Night Stretcher, Energy Retrieval e Max Rod: dagli scarti alla mano', () => {
  let s = ready(deckOf([['Budew', 4], ['Night Stretcher', 1], ['Energy Retrieval', 1], ['Max Rod', 1]]));
  fails(s, { type: 'playTrainer', card: inHandOrGive(s, 'Night Stretcher') }, /Negli scarti non ci sono/);
  for (const n of ['Budew', 'Psychic Energy', 'Psychic Energy']) { const i = find(s, 0, 'deck', n); s.players[0].deck.splice(s.players[0].deck.indexOf(i), 1); s.players[0].discard.push(i); }
  s = playT(s, 'Night Stretcher'); s = choose(s, [pickNamed(s, 'Budew')]);
  assert.ok(hand(s, 0, 'Budew'));
  s = playT(s, 'Energy Retrieval'); assert.equal(s.pending.max, 2); s = choose(s, opts(s));
  assert.equal(s.players[0].hand.filter(i => nameOf(s, i) === 'Psychic Energy').length >= 2, true);
});

test('Crispin: 2 Energie base di tipi diversi, una in mano e una su un Pokémon', () => {
  let s = ready(deckOf([['Budew', 4], ['Crispin', 1], ['Fire Energy', 3]]));
  s = playT(s, 'Crispin');
  const psy = opts(s).filter(i => nameOf(s, i) === 'Psychic Energy'), fire = pickNamed(s, 'Fire Energy');
  fails(s, { type: 'choose', picks: psy.slice(0, 2) }, /tipi diversi/);
  s = choose(s, [psy[0], fire]);
  s = choose(s, [fire]);                    // Fire to the hand
  s = choose(s, ['0:active']);              // Psychic onto the Active
  assert.ok(hand(s, 0, 'Fire Energy'));
  assert.equal(nameOf(s, s.players[0].active.energy[0]), 'Psychic Energy');
});

test('Judge: tutti e due rimescolano la mano e pescano 4; Special Red Card e Unfair Stamp con le loro condizioni', () => {
  let s = ready(deckOf([['Budew', 4], ['Judge', 1], ['Special Red Card', 1], ['Unfair Stamp', 1]]));
  s = playT(s, 'Judge');
  assert.equal(s.players[0].hand.length, 4); assert.equal(s.players[1].hand.length, 4);
  fails(s, { type: 'playTrainer', card: inHandOrGive(s, 'Special Red Card') }, /3 premi o meno/);
  s.players[1].prizes.splice(0, 3);
  s = playT(s, 'Special Red Card');
  assert.equal(s.players[1].hand.length, 3);
  fails(s, { type: 'playTrainer', card: inHandOrGive(s, 'Unfair Stamp') }, /andato KO/);
  s.players[0].koOn = s.turn - 1;
  s = playT(s, 'Unfair Stamp');
  assert.equal(s.players[0].hand.length, 5); assert.equal(s.players[1].hand.length, 2);
});

test('Hilda, Petrel, Cyrano e Dawn: cercano esattamente quello che dicono', () => {
  let s = ready(deckOf([['Budew', 4], ['Hilda', 1], ["Team Rocket's Petrel", 1], ['Cyrano', 1], ['Dawn', 1], ['Dreepy', 1], ['Drakloak', 1], ['Dragapult ex', 1], ['Fezandipiti ex', 2], ['Switch', 1]]));
  s = playT(s, 'Hilda');
  assert.ok(names(s, opts(s)).every(n => ['Drakloak', 'Dragapult ex'].includes(n)));
  const evo = opts(s)[0]; s = choose(s, [evo]); s = choose(s, [opts(s)[0]]);
  assert.ok(s.players[0].hand.includes(evo));
  s.players[0].used.supporter = false;
  s = playT(s, "Team Rocket's Petrel");
  assert.ok(opts(s).every(i => db.get(s.instances[i]).supertype === 'Trainer'));
  s = choose(s, [opts(s)[0]]);
  s.players[0].used.supporter = false;
  s = playT(s, 'Cyrano'); assert.equal(s.pending.max, 3);
  assert.ok(names(s, opts(s)).every(n => / ex$/.test(n)));
  s = choose(s, opts(s));
  s.players[0].used.supporter = false;
  s = playT(s, 'Dawn');
  assert.ok(names(s, opts(s)).every(n => ['Budew', 'Dreepy'].includes(n)));
});

test('Pokégear 3.0 guarda solo le prime 7 carte, Dusk Ball le ultime 7', () => {
  let s = ready(deckOf([['Budew', 4], ['Pokégear 3.0', 1], ['Dusk Ball', 1], ['Judge', 4]]));
  const top7 = s.players[0].deck.slice(0, 7);
  s = playT(s, 'Pokégear 3.0');
  if (s.pending) { assert.ok(opts(s).every(i => top7.includes(i))); s = choose(s, []); }
  const bottom7 = s.players[0].deck.slice(-7);
  s = playT(s, 'Dusk Ball');
  if (s.pending) assert.ok(opts(s).every(i => bottom7.includes(i)));
});

test('Crushing Hammer: con testa scarta un’Energia di un Pokémon avversario', () => {
  let seen = 0;
  for (let seed = 1; seed < 20 && seen < 2; seed++) {
    let s = ready(deckOf([['Budew', 4], ['Crushing Hammer', 1]]), deckOf([['Budew', 4]]));
    const e = find(s, 1, 'deck', 'Psychic Energy'); s.players[1].deck.splice(s.players[1].deck.indexOf(e), 1); s.players[1].active.energy.push(e);
    s.rng = seed;
    s = playT(s, 'Crushing Hammer');
    if (s.pending) { seen |= 1; s = choose(s, [e]); assert.equal(s.players[1].active.energy.length, 0); assert.ok(s.players[1].discard.includes(e)); }
    else { seen |= 2; assert.equal(s.players[1].active.energy.length, 1); }
  }
});

test('Crushing Hammer: con due Pokémon uguali il registro dice quale perde l’Energia', () => {
  for (let seed = 1; seed < 40; seed++) {
    let s = ready(deckOf([['Budew', 4], ['Crushing Hammer', 1]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'], bench: [[], ['Budew']] });
    const take = () => { const e = find(s, 1, 'deck', 'Psychic Energy'); s.players[1].deck.splice(s.players[1].deck.indexOf(e), 1); return e; };
    const ea = take(), eb = take(); s.players[1].active.energy.push(ea); s.players[1].bench[0].energy.push(eb);
    s.rng = seed;
    s = playT(s, 'Crushing Hammer'); if (!s.pending) continue;
    const r = A(s, { type: 'choose', picks: [eb] });
    assert.ok(r.log.some(l => /Budew \(in panchina\) viene scartata/.test(l)), r.log.join(' | '));
    assert.equal(r.state.players[1].active.energy.length, 1);
    return;
  }
  assert.fail('nessuna testa in 40 lanci');
});

test('Energy Switch, Switch, Jumbo Ice Cream e Wondrous Patch', () => {
  let s = ready(deckOf([['Budew', 4], ['Energy Switch', 1], ['Switch', 1], ['Jumbo Ice Cream', 1], ['Wondrous Patch', 1], ['Munkidori', 1]]), deckOf([['Budew', 4]]), { active: ['Budew', 'Budew'], bench: [['Munkidori'], []] });
  const e = find(s, 0, 'deck', 'Psychic Energy'); s.players[0].deck.splice(s.players[0].deck.indexOf(e), 1); s.players[0].active.energy.push(e);
  s = playT(s, 'Energy Switch'); s = choose(s, [e]);
  assert.deepEqual(opts(s), ['0:bench:0']);           // not the Pokémon it comes from
  s = choose(s, ['0:bench:0']);
  assert.equal(s.players[0].bench[0].energy[0], e);
  s = playT(s, 'Switch'); s = choose(s, ['0:bench:0']);
  assert.equal(nameOf(s, s.players[0].active.cards[0]), 'Munkidori');
  fails(s, { type: 'playTrainer', card: inHandOrGive(s, 'Jumbo Ice Cream') }, /almeno 3 Energie/);
  const p2 = find(s, 0, 'deck', 'Psychic Energy'); s.players[0].deck.splice(s.players[0].deck.indexOf(p2), 1); s.players[0].discard.push(p2);
  fails(s, { type: 'playTrainer', card: inHandOrGive(s, 'Wondrous Patch') }, /Pokémon Psico in panchina/);
});

test("AZ's Tranquility: scambia l'attivo e cura 80 se va in panchina un Pokémon ex", () => {
  let s = ready(deckOf([['Budew', 4], ["AZ's Tranquility", 2], ['Fezandipiti ex', 1]]), deckOf([['Budew', 4]]), { active: ['Fezandipiti ex', 'Budew'], bench: [['Budew'], []] });
  s.players[0].active.damage = 120;
  s = playT(s, "AZ's Tranquility"); s = choose(s, ['0:bench:0']);
  assert.equal(nameOf(s, s.players[0].active.cards[0]), 'Budew');
  assert.equal(nameOf(s, s.players[0].bench[0].cards[0]), 'Fezandipiti ex');
  assert.equal(s.players[0].bench[0].damage, 40);
});

test('le scelte di un effetto si annullano e si rifanno con il registro', async () => {
  const { Game } = await import('../src/game.js');
  const { list } = await import('./helpers.js');
  const g = new Game(db, { decks: [list('zoroark').cards, list('talonflame').cards], seed: 4 });
  g.do({ type: 'start', first: 0 });
  for (const p of [0, 1]) g.do({ type: 'setActive', player: p, card: g.state.players[p].hand.find(i => { const c = db.get(g.state.instances[i]); return c.supertype === 'Pokemon' && c.subtypes.includes('Basic'); }) });
  g.do({ type: 'ready' });
  const s0 = g.state, pad = find(s0, 0, 'deck', 'Poké Pad') || find(s0, 0, 'hand', 'Poké Pad');
  // put a Poké Pad in the hand through a move, then play it, choose, go back and choose differently
  if (!hand(s0, 0, 'Poké Pad')) g.do({ type: 'move', player: 0, card: pad, from: 'deck', to: 'hand' });
  g.do({ type: 'playTrainer', card: hand(g.state, 0, 'Poké Pad') });
  const at = g.cursor, [a, b] = g.state.pending.options;
  g.do({ type: 'choose', picks: [a] });
  g.goto(at);
  const r = g.do({ type: 'choose', picks: [b] });
  assert.equal(r.branched, true);
  assert.ok(g.state.players[0].hand.includes(b));
});

test('se non c’è niente da scegliere l’effetto va avanti da solo (Crushing Hammer contro un Pokémon senza Energie)', () => {
  for (let seed = 1; seed < 20; seed++) {
    let s = ready(deckOf([['Budew', 4], ['Crushing Hammer', 1]]));
    s.rng = seed; s = playT(s, 'Crushing Hammer');
    assert.equal(s.pending, null); assert.equal(s.effect, null);
  }
});

test('Adventure Lantern è uno Strumento: cerca un’Energia Fuoco base e una Lampo base', () => {
  let s = ready(deckOf([['Budew', 4], ['Adventure Lantern', 1], ['Fire Energy', 2], ['Lightning Energy', 2]]));
  assert.ok(db.byName('Adventure Lantern').subtypes.includes('Item'));
  s = playT(s, 'Adventure Lantern');
  assert.ok(names(s, opts(s)).every(n => n === 'Fire Energy')); s = choose(s, [opts(s)[0]]);
  assert.ok(names(s, opts(s)).every(n => n === 'Lightning Energy')); s = choose(s, [opts(s)[0]]);
  assert.ok(hand(s, 0, 'Fire Energy') && hand(s, 0, 'Lightning Energy'));
});

test('una ricerca con meno carte di quelle richieste le prende tutte (Explorer’s Guidance con 1 carta nel mazzo)', () => {
  let s = ready(deckOf([['Budew', 4], ["Explorer's Guidance", 2]]));
  const eg = give(s, 0, "Explorer's Guidance"), P = s.players[0]; P.discard.push(...P.deck.splice(1));   // one card left in the deck
  s = A(s, { type: 'playTrainer', card: eg }).state;
  assert.equal(s.pending.min, 1);
  const only = opts(s)[0];
  s = choose(s, [only]);
  assert.ok(s.players[0].hand.includes(only));
  assert.equal(s.players[0].deck.length, 0);
});
