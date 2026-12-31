// The plan of N's Zoroark ex: the notes of the group from the logs of games against the bot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, list, deckOf, A, play } from './helpers.js';
import { botMove, H } from '../src/bot.js';
import { ZOROARK } from '../src/plans/zoroark.js';

const name = (s, i) => db.get(s.instances[i]).name;
const end = s => A(s, { type: 'endTurn' }).state;
// the Zoroark list against a deck of the opponent; turn 3, the Zoroark player to move
function start(opp, { active = ["N's Zorua", 'Budew'], bench = [[], []] } = {}) {
  return end(end(play(list('zoroark').cards, deckOf(opp), { active, bench })));
}
// the hand of a player made of these cards (taken from the deck), the rest back into the deck
function handOf(s, p, names) {
  const P = s.players[p]; P.deck.push(...P.hand); P.hand = [];
  for (const n of names) { let i = P.deck.find(x => name(s, x) === n);
    // a card among the prizes is swapped with a card of the deck
    if (!i) { const k = P.prizes.findIndex(x => name(s, x) === n); if (k < 0) throw new Error('nel mazzo manca ' + n); i = P.prizes[k]; P.prizes[k] = P.deck.pop(); P.deck.push(i); }
    P.deck.splice(P.deck.indexOf(i), 1); P.hand.push(i); }
  return s;
}
// a card put on a slot as its top card (an evolved Pokémon made up for the test)
let uid = 0;
const become = (s, sl, n) => { const i = 'z' + uid++; s.instances[i] = db.byName(n).id; sl.cards.push(i); return sl; };
const stadium = (s, n) => { const i = 'z' + uid++; s.instances[i] = db.byName(n).id; s.stadium = { card: i, owner: 1 }; return s; };
// the bot plays its whole turn (level 2, a short budget); every move is recorded with the names of its cards
function turn(s, p = 0) {
  const mem = {}, moves = [];
  for (let k = 0; k < 80 && s.phase === 'play'; k++) {
    const q = s.pending, who = q ? (q.type === 'choice' ? q.player : q.players[0]) : s.current;
    if (who !== p) break;
    const m = botMove(s, db, p, mem, { budget: 150 }); if (!m) break;
    moves.push({ ...m, cardName: m.card ? name(s, m.card) : undefined, picksNames: m.picks ? m.picks.map(x => s.instances[x] ? name(s, x) : x) : undefined, prompt: q && q.prompt });
    s = A(s, m).state;
    if (m.type === 'endTurn' || m.type === 'attack') break;
  }
  return { s, moves };
}

test('Zoroark: Meowth ex non va in panchina sotto Team Rocket’s Watchtower (abilità spenta, solo due premi)', () => {
  let s = start([['Mega Kangaskhan ex', 2], ['Budew', 2]], { active: ["N's Zorua", 'Mega Kangaskhan ex'] });
  stadium(s, "Team Rocket's Watchtower"); handOf(s, 0, ['Meowth ex', 'Darkness Energy']);
  const { moves } = turn(s);
  assert.ok(!moves.some(m => m.type === 'bench' && m.cardName === 'Meowth ex'), JSON.stringify(moves.map(m => m.type + ':' + (m.cardName || ''))));
});

test('Zoroark: Meowth ex mai dopo l’Aiuto del turno; Watchtower aspetta Meowth quando serve', () => {
  let s = start([['Mega Kangaskhan ex', 2], ['Budew', 2]], { active: ["N's Zorua", 'Mega Kangaskhan ex'] });
  handOf(s, 0, ["Team Rocket's Watchtower", 'Meowth ex', 'Darkness Energy']);
  const P = s.players[0], meowth = P.hand.find(i => name(s, i) === 'Meowth ex'), tower = db.byName("Team Rocket's Watchtower");
  // a hand with no Supporter: Meowth ex is played for one, so the Stadium waits (it would take its Ability away)
  assert.equal(ZOROARK.skip(s, db, 0, { type: 'bench', card: meowth }, H), false);
  assert.equal(ZOROARK.hold(s, db, 0, tower, H), true);
  // the Supporter of the turn played (the log: Watchtower, Judge, then Meowth ex): Meowth ex stays in the hand, the Stadium goes
  P.used.supporter = true;
  assert.equal(ZOROARK.skip(s, db, 0, { type: 'bench', card: meowth }, H), true);
  assert.equal(ZOROARK.hold(s, db, 0, tower, H), false);
});

test('Zoroark: senza uno Zoroark carico Lillie’s Determination vale più di Black Belt’s Training', () => {
  let s = start([['Dreepy', 4], ['Dragapult ex', 2], ['Budew', 2]], { active: ["N's Zorua", 'Dreepy'] });
  become(s, s.players[1].active, 'Drakloak'); become(s, s.players[1].active, 'Dragapult ex');
  handOf(s, 0, ['Meowth ex', 'Darkness Energy', "N's PP Up", 'Night Stretcher', 'Poké Pad']);
  const w = n => ZOROARK.want(s, db, 0, db.byName(n), H);
  assert.ok(w("Lillie's Determination") > w("Black Belt's Training"), `${w("Lillie's Determination")} contro ${w("Black Belt's Training")}`);
  // with a Zoroark ex loaded the knock out is near: the order goes back to the plan of before
  const z = s.players[0].active; become(s, z, "N's Zoroark ex"); handOf(s, 0, ['Darkness Energy', 'Darkness Energy']);
  z.energy.push(...s.players[0].hand.splice(0, 2));
  assert.equal(w("Lillie's Determination"), undefined);
});

test('Zoroark: l’Energia va su Zorua, non sul N’s Zekrom attivo', () => {
  // as in the log (turn 6): the Zorua on the Bench already has one Energy, N's Zekrom in the Active Spot has none
  let s = start([['Budew', 4]], { active: ["N's Zekrom", 'Budew'], bench: [["N's Zorua"], []] });
  handOf(s, 0, ['Darkness Energy', 'Darkness Energy']); const P = s.players[0], e = P.hand.pop(); P.bench[0].energy.push(e);
  const { moves } = turn(s);
  const at = moves.find(m => m.type === 'attachEnergy');
  assert.ok(at, 'ha assegnato l’Energia');
  assert.equal(at.target, '0:bench:0');
});

test('Zoroark: Budew resta prezioso come attivo anche dopo il turno 8, finché nessuno Zoroark è pronto', () => {
  let s = start([['Budew', 4]], { active: ["N's Zorua", 'Budew'], bench: [['Budew'], []] });
  s.turn = 10;
  assert.equal(ZOROARK.activeBonus(s, db, 0, '0:bench:0', H), 80);
  // a Zoroark ex loaded and ready: Budew goes back to an ordinary Pokémon
  const z = s.players[0].active; become(s, z, "N's Zoroark ex"); handOf(s, 0, ['Darkness Energy', 'Darkness Energy']);
  z.energy.push(...s.players[0].hand.splice(0, 2));
  assert.equal(ZOROARK.activeBonus(s, db, 0, '0:bench:0', H), undefined);
});

test('Zoroark: con la mano vuota e senza Aiuto, Meowth ex prima del secondo Zorua (per Lillie’s il turno dopo)', () => {
  let s = start([['Drilbur', 4]], { active: ['Munkidori', 'Drilbur'], bench: [["N's Zorua"], []] });
  handOf(s, 0, []);
  const w = n => ZOROARK.want(s, db, 0, db.byName(n), H);
  assert.ok(w('Meowth ex') > w("N's Zorua"), `${w('Meowth ex')} contro ${w("N's Zorua")}`);
  // with a Supporter in the hand Meowth ex is not needed
  handOf(s, 0, ["Lillie's Determination"]);
  assert.ok(!(w('Meowth ex') > w("N's Zorua")));
});

test('Zoroark: N’s PP Up resta in mano senza uno Zorua in panchina, niente Energia su Meowth ex in panchina', () => {
  let s = start([['Drilbur', 4]], { active: ['Pecharunt ex', 'Drilbur'], bench: [["N's Zekrom", 'Meowth ex'], []] });
  const pp = db.byName("N's PP Up");
  assert.equal(ZOROARK.hold(s, db, 0, pp, H), true);
  handOf(s, 0, ['Darkness Energy']); const e = s.players[0].hand[0];
  assert.equal(ZOROARK.skip(s, db, 0, { type: 'attachEnergy', card: e, target: '0:bench:1' }, H), true);    // Meowth ex
  // a Zorua on the Bench: N's PP Up has its target
  s = start([['Drilbur', 4]], { active: ['Pecharunt ex', 'Drilbur'], bench: [["N's Zekrom", "N's Zorua"], []] });
  assert.equal(ZOROARK.hold(s, db, 0, pp, H), false);
});

test('Zoroark: mai Energie su Budew; Trade si ferma quando il mazzo sta finendo', () => {
  let s = start([['Dreepy', 4]], { active: ['Budew', 'Dreepy'], bench: [["N's Zorua"], []] });
  handOf(s, 0, ['Darkness Energy', 'Poké Pad']); const e = s.players[0].hand[0];
  assert.equal(ZOROARK.skip(s, db, 0, { type: 'attachEnergy', card: e, target: '0:active' }, H), true);     // Budew
  assert.equal(ZOROARK.skip(s, db, 0, { type: 'attachEnergy', card: e, target: '0:bench:0' }, H), false);   // Zorua
  const trade = { type: 'ability', target: '0:bench:0', name: 'Trade' };
  assert.equal(ZOROARK.skip(s, db, 0, trade, H), false);
  s.players[0].deck = s.players[0].deck.slice(0, 4);
  assert.equal(ZOROARK.skip(s, db, 0, trade, H), true);
});

test('Zoroark: con Meowth ex bloccato attivo, l’unica Energia paga la ritirata e Zoroark attacca (niente Trade prima)', () => {
  let s = start([['Budew', 4], ['Dreepy', 4]], { active: ['Meowth ex', 'Budew'], bench: [["N's Zorua", "N's Zekrom"], ['Dreepy']] });
  const P = s.players[0]; become(s, P.bench[0], "N's Zoroark ex");
  handOf(s, 0, ['Darkness Energy', 'Darkness Energy', 'Darkness Energy']); P.bench[0].energy.push(P.hand.pop(), P.hand.pop());
  assert.equal(ZOROARK.skip(s, db, 0, { type: 'ability', target: '0:bench:0', name: 'Trade' }, H), true);
  const { moves } = turn(s), seq = moves.map(m => m.type + ':' + (m.cardName || m.name || ''));
  assert.ok(!seq.includes('ability:Trade'), seq.join(' '));
  assert.deepEqual(moves.filter(m => ['attachEnergy', 'retreat', 'attack'].includes(m.type)).map(m => m.type), ['attachEnergy', 'retreat', 'attack'], seq.join(' '));
});

test('Zoroark contro Lucario: Meowth ex solo a mano morta, Budew presto, Pecharunt ex non attivo contro la sua debolezza', () => {
  let s = start([['Riolu', 4], ['Mega Lucario ex', 2]], { active: ['Munkidori', 'Riolu'], bench: [["N's Zorua", "N's Zorua"], []] });
  // turn 2 of the log: a hand that can still set up (Ultra Ball, Poffin), no Supporter
  handOf(s, 0, ['Ultra Ball', 'Buddy-Buddy Poffin', 'Darkness Energy']);
  const w = n => ZOROARK.want(s, db, 0, db.byName(n), H);
  assert.ok(w('Budew') > w('Meowth ex'), `Budew ${w('Budew')} contro Meowth ex ${w('Meowth ex')}`);
  // Pecharunt ex against a Fighting Active: worth far less as the new Active
  s = start([['Riolu', 4], ['Mega Lucario ex', 2]], { active: ['Munkidori', 'Riolu'], bench: [['Pecharunt ex', "N's Zekrom"], []] });
  become(s, s.players[1].active, 'Mega Lucario ex');
  assert.equal(ZOROARK.activeBonus(s, db, 0, '0:bench:0', H), -150);
  assert.ok(!ZOROARK.activeBonus(s, db, 0, '0:bench:1', H));
});

// a log of the group against Dragapult (20/12): no knock out on Moltres while the big one (Dragapult ex) comes next turn
test('primo KO: niente KO da 1 premio che regala Unfair Stamp mentre il KO su un Pokémon ex arriva il turno dopo', () => {
  let s = start([['Moltres', 2], ['Dreepy', 2], ['Dragapult ex', 2], ['Unfair Stamp', 2]], { active: ["N's Zorua", 'Moltres'], bench: [['Budew', "N's Zorua"], ['Dreepy']] });
  const P = s.players[0], O = s.players[1];
  for (const sl of [P.active, P.bench[1]]) { become(s, sl, "N's Zoroark ex"); sl.energy.push(...P.deck.filter(i => name(s, i) === 'Darkness Energy').slice(0, 2).map(i => (P.deck.splice(P.deck.indexOf(i), 1), i))); }
  const atk = { name: 'Night Joker', text: '' }, e = { ko: true, prizes: 1 };
  // no Unfair Stamp seen yet: the knock out is fine
  assert.equal(ZOROARK.attackBonus(s, db, 0, '0:active', '1:active', atk, e, H), undefined);
  O.discard.push(O.deck.find(i => name(s, i) === 'Unfair Stamp'));
  // Dreepy is not a Pokémon ex: still fine
  assert.equal(ZOROARK.attackBonus(s, db, 0, '0:active', '1:active', atk, e, H), undefined);
  become(s, O.bench[0], 'Dragapult ex');
  assert.equal(ZOROARK.attackBonus(s, db, 0, '0:active', '1:active', atk, e, H), -1000, 'Itchy Pollen di nuovo, il KO da 2 premi il turno dopo');
  // a 2-prize knock out, or Budew's own attack, are never held back
  assert.equal(ZOROARK.attackBonus(s, db, 0, '0:active', '1:active', atk, { ko: true, prizes: 2 }, H), undefined);
});

// a second log against Dragapult (20/12), replayed by the bot: with three Darkness Energy in the hand, Ultra Ball discarded
// Judge and the other Ultra Ball (all three Energy counted as "the Energy of this turn"); turn 2 ended with one Zorua
test('con tre Energie Oscurità in mano la terza si scarta prima di Judge e di Ultra Ball', () => {
  let s = start([['Dreepy', 4], ['Dragapult ex', 2]], { active: ["N's Zorua", 'Dreepy'] });
  s = handOf(s, 0, ['Darkness Energy', 'Judge', 'Ultra Ball', 'Darkness Energy', 'Darkness Energy', 'Ultra Ball']);
  const P = s.players[0], dk = P.hand.filter(i => name(s, i) === 'Darkness Energy');
  const w = i => ZOROARK.want(s, db, 0, db.get(s.instances[i]), H, i);
  assert.equal(w(dk[0]), 8.5, 'la prima resta: è l’Energia del turno');
  assert.equal(w(dk[2]), 4.5, 'la terza è la prima da scartare');
});

// logs of the group against Crustle (20/12): Shred and Munkidori are the damage; Munkidori taken back and never benched
test('contro Crustle Munkidori torna in gioco e l’ultimo posto in panchina è suo', () => {
  let s = start([['Dwebble', 4], ['Crustle', 2]], { active: ["N's Zorua", 'Dwebble'] });
  const O = s.players[1]; become(s, O.active, 'Crustle');
  // the Crustle with Mysterious Rock Inn
  O.active.cards[O.active.cards.length - 1] = (() => { const i = 'z' + uid++; s.instances[i] = db.cardsNamed('Crustle').find(c => c.abilities.some(a => a.name === 'Mysterious Rock Inn')).id; return i; })();
  const munk = db.byName('Munkidori'), fez = db.byName('Fezandipiti ex');
  assert.equal(ZOROARK.want(s, db, 0, munk, H), 9);
  while (s.players[0].bench.length < H.benchMax(s, db, 0) - 1) { const i = 'z' + uid++; s.instances[i] = db.byName("N's Zorua").id; s.players[0].bench.push({ cards: [i], energy: [], tools: [], damage: 0, cond: {}, fx: {}, ab: {} }); }
  assert.equal(ZOROARK.spare(s, db, 0, fez, H), true, 'Fezandipiti ex aspetta in mano');
  assert.equal(ZOROARK.spare(s, db, 0, munk, H), false);
});

// a log of the group against Crustle (20/12, turn 8): Fezandipiti ex onto the Bench (Flip the Script) filled it, then
// Trade discarded N's Zekrom and Ultra Ball took a Munkidori that could not go down
test('contro Crustle Fezandipiti ex non prende il posto di Zekrom e Munkidori', () => {
  let s = start([['Dwebble', 4], ['Crustle', 2]], { active: ['Budew', 'Dwebble'] });
  const O = s.players[1]; become(s, O.active, 'Crustle');
  O.active.cards[O.active.cards.length - 1] = (() => { const i = 'z' + uid++; s.instances[i] = db.cardsNamed('Crustle').find(c => c.abilities.some(a => a.name === 'Mysterious Rock Inn')).id; return i; })();
  const P = s.players[0], slot = n => { const i = 'z' + uid++; s.instances[i] = db.byName(n).id; return { cards: [i], energy: [], tools: [], damage: 0, cond: {}, fx: {}, ab: {} }; };
  P.bench = [slot('Pecharunt ex'), slot("N's Zorua"), slot("N's Zorua"), slot("N's Zorua")];
  s = handOf(s, 0, ['Fezandipiti ex', 'Darkness Energy', "N's Zekrom"]);
  const fez = P.hand[0];
  assert.equal(ZOROARK.skip(s, db, 0, { type: 'bench', card: fez }, H), true);
  const { moves } = turn(s);
  assert.ok(!moves.some(m => m.type === 'bench' && m.cardName === 'Fezandipiti ex'), 'Fezandipiti ex resta in mano');
  assert.ok(moves.some(m => m.type === 'bench' && m.cardName === "N's Zekrom"), 'Zekrom va in panchina');
  // with the Bench full Munkidori is not what Ultra Ball takes
  P.bench.push(slot('Fezandipiti ex'));
  assert.notEqual(ZOROARK.want(s, db, 0, db.byName('Munkidori'), H), 9);
});

// a log of the group against Dragapult (20/12), with the list of December 2026 (Yveltal): Poké Pad took Yveltal, then
// Munkidori (a tie), instead of N's Zorua on turn 2; and the Energy went on Yveltal for Clutch while Zorua had none
test('Zoroark: Poké Pad prende Zorua, non Yveltal o Munkidori; niente Energia a Yveltal finché Zorua non è carico', () => {
  let s = play(deckOf([['Dreepy', 4], ['Munkidori', 1]]), list('zoroark2').cards, { active: ['Munkidori', "N's Zekrom"] });
  s = end(s);
  s = handOf(s, 1, ['Poké Pad', 'Darkness Energy']);
  const pad = s.players[1].hand[0];
  s = A(s, { type: 'playTrainer', card: pad }).state;
  const m = botMove(s, db, 1, {}, { level: 1 });
  assert.equal(name(s, m.picks[0]), "N's Zorua");
  s = A(s, m).state;
  const P = s.players[1], slot = n => { const i = 'z' + uid++; s.instances[i] = db.byName(n).id; return { cards: [i], energy: [], tools: [], damage: 0, cond: {}, fx: {}, ab: {} }; };
  P.bench.push(slot("N's Zorua"), slot('Yveltal'));
  assert.equal(ZOROARK.skip(s, db, 1, { type: 'attachEnergy', card: P.hand.find(i => name(s, i) === 'Darkness Energy'), target: `1:bench:${P.bench.length - 1}` }, H), true);
});

// a game of the group against Crustle (21/12): Boss's Orders on a Benched Mega Kangaskhan ex even with no knock out
// (Rampaging Thunder 250, then it is stuck: Retreat 3), and a second Munkidori on the Bench
test('Zoroark contro Crustle: Boss’s Orders su Mega Kangaskhan ex anche senza KO, due Munkidori', () => {
  let s = start([['Azurill', 2], ['Crustle', 2], ['Mega Kangaskhan ex', 2]], { active: ["N's Zorua", 'Azurill'], bench: [[], ['Mega Kangaskhan ex']] });
  const O = s.players[1];
  const ci = 'z' + uid++; s.instances[ci] = db.cardsNamed('Crustle').find(c => c.abilities.some(a => a.name === 'Mysterious Rock Inn')).id;
  O.bench.push({ cards: [ci], energy: [], tools: [], damage: 0, cond: {}, fx: {}, ab: {} });
  const P = s.players[0]; become(s, P.active, "N's Zoroark ex");
  for (let k = 0; k < 2; k++) { const i = 'z' + uid++; s.instances[i] = db.byName('Darkness Energy').id; P.active.energy.push(i); }
  const zi = 'z' + uid++; s.instances[zi] = db.byName("N's Zekrom").id; P.bench.push({ cards: [zi], energy: [], tools: [], damage: 0, cond: {}, fx: {}, ab: {} });
  assert.equal(ZOROARK.gustTo(s, db, 0, H), '1:bench:0');
  const mi = 'z' + uid++; s.instances[mi] = db.byName('Munkidori').id; P.bench.push({ cards: [mi], energy: [], tools: [], damage: 0, cond: {}, fx: {}, ab: {} });
  assert.equal(ZOROARK.want(s, db, 0, db.byName('Munkidori'), H), 7);
});

// notes of the group against Crustle (21/12): Azurill is never knocked out (it is not on the way to the six prizes, and with
// Gravity Gemstone it costs the opponent an Energy to retreat); a Mega Kangaskhan ex stuck in the Active Spot stays there
// while Munkidori moves the damage counters; the knock out that wins the game is always taken
test('Zoroark contro Crustle: niente KO su Azurill, Kangaskhan bloccato resta lì, il KO della vittoria sì', () => {
  let s = start([['Azurill', 2], ['Crustle', 2], ['Mega Kangaskhan ex', 2], ['Spiky Energy', 6]], { active: ["N's Zorua", 'Azurill'], bench: [[], ['Mega Kangaskhan ex']] });
  const O = s.players[1], P = s.players[0], slot = n => { const i = 'z' + uid++; s.instances[i] = db.byName(n).id; return { cards: [i], energy: [], tools: [], damage: 0, cond: {}, fx: {}, ab: {} }; };
  const ci = 'z' + uid++; s.instances[ci] = db.cardsNamed('Crustle').find(c => c.abilities.some(a => a.name === 'Mysterious Rock Inn')).id;
  O.bench.push({ cards: [ci], energy: [], tools: [], damage: 0, cond: {}, fx: {}, ab: {} });
  become(s, P.active, "N's Zoroark ex");
  for (let k = 0; k < 2; k++) { const i = 'z' + uid++; s.instances[i] = db.byName('Darkness Energy').id; P.active.energy.push(i); }
  P.bench.push(slot("N's Zekrom"), slot('Munkidori'));
  const de = 'z' + uid++; s.instances[de] = db.byName('Darkness Energy').id; P.bench[P.bench.length - 1].energy.push(de);
  const atk = { type: 'attack', name: 'Night Joker' };
  assert.equal(ZOROARK.skip(s, db, 0, atk, H), false, 'senza Gravity Gemstone Azurill va KO');
  const gg = 'z' + uid++; s.instances[gg] = db.byName('Gravity Gemstone').id; O.active.tools.push(gg);
  assert.equal(ZOROARK.skip(s, db, 0, atk, H), true, 'con Gravity Gemstone Azurill resta');
  assert.equal(ZOROARK.spareTarget(s, db, 0, '1:bench:1', H), false);
  // Mega Kangaskhan ex in the Active Spot with 250 damage and one Energy: stuck
  [O.active, O.bench[0]] = [O.bench[0], O.active]; O.active.damage = 250;
  const sp = 'z' + uid++; s.instances[sp] = db.byName('Spiky Energy').id; O.active.energy.push(sp);
  assert.equal(ZOROARK.skip(s, db, 0, atk, H), true, 'Kangaskhan bloccato resta');
  // with two Energy it could attack next turn: the knock out is taken
  const sp2 = 'z' + uid++; s.instances[sp2] = db.byName('Spiky Energy').id; O.active.energy.push(sp2);
  assert.equal(ZOROARK.skip(s, db, 0, atk, H), false);
  O.active.energy.pop();
  // the last prizes: the knock out wins the game
  while (P.prizes.length > 3) P.discard.push(P.prizes.pop());
  assert.equal(ZOROARK.skip(s, db, 0, atk, H), false);
});

// the choice is made attack by attack: N's Zekrom has two, and only the one that knocks out the Pokémon to spare is left out
// (before, with Rampaging Thunder enough for the knock out, Shred was left out too and the turn ended with no attack)
test('Zoroark contro Crustle: si scarta solo l’attacco che manda KO, non gli altri', () => {
  const s = start([['Azurill', 2], ['Crustle', 2], ['Mega Kangaskhan ex', 2], ['Spiky Energy', 6]], { active: ["N's Zekrom", 'Mega Kangaskhan ex'], bench: [[], ['Azurill']] });
  const O = s.players[1], P = s.players[0], make = id => { const i = 'z' + uid++; s.instances[i] = id; return i; }, slot = id => ({ cards: [make(id)], energy: [], tools: [], damage: 0, cond: {}, fx: {}, ab: {} });
  O.bench.push(slot(db.cardsNamed('Crustle').find(c => c.abilities.some(a => a.name === 'Mysterious Rock Inn')).id));
  const cost = Math.max(...db.byName("N's Zekrom").attacks.map(a => a.cost.length));
  for (let k = 0; k < cost; k++) P.active.energy.push(make(db.byName('Darkness Energy').id), make(db.byName('Lightning Energy').id));
  P.bench.push(slot(db.byName('Munkidori').id)); P.bench[P.bench.length - 1].energy.push(make(db.byName('Darkness Energy').id));
  O.active.energy.push(make(db.byName('Spiky Energy').id)); O.active.damage = 200;   // 100 HP left: Shred (70) no, Rampaging Thunder (250) yes
  const skip = name => ZOROARK.skip(s, db, 0, { type: 'attack', name }, H);
  assert.equal(skip('Rampaging Thunder'), true, 'il KO su Kangaskhan bloccato si evita');
  assert.equal(skip('Shred'), false, 'Shred non fa KO: si può usare');
  const m = botMove(s, db, 0, {}, { level: 1 });
  assert.notDeepEqual([m.type, m.name], ['attack', 'Rampaging Thunder']);
  O.active.damage = 230;   // 70 left: now Shred knocks out too
  assert.equal(skip('Shred'), true);
});

// the log of 31/12 (Dragapult against N's Zoroark, turn 4): Budew retreated for Meowth ex before Last-Ditch Catch and Trade, with
// no Itchy Pollen; then an Energy went into the retreat of Meowth ex and was missing on turn 10
test('Budew che può attaccare non si ritira per Meowth ex prima di pescare', () => {
  let s = start([['Dreepy', 4], ['Budew', 4]], { active: ['Budew', 'Budew'], bench: [["N's Zorua"], ['Dreepy']] });
  handOf(s, 0, ['Meowth ex', "N's Zoroark ex", "N's PP Up", 'Darkness Energy', 'Ultra Ball', 'Poké Pad', 'Binding Mochi']);
  stadium(s, "N's Castle"); s.players[0].noItemsOn = s.turn;
  s.players[0].bench[0].energy.push(s.players[0].deck.find(i => name(s, i) === 'Darkness Energy')); s.players[0].deck = s.players[0].deck.filter(i => i !== s.players[0].bench[0].energy[0]);
  for (const rng of [7932, 15851, 23770]) { const t = structuredClone(s); t.rng = rng; const { moves } = turn(t);
    const r = moves.findIndex(m => m.type === 'retreat'), draw = moves.findIndex(m => m.type === 'ability' && m.name === 'Trade');
    assert.ok(r < 0 || r > draw, JSON.stringify(moves.map(m => m.type + ':' + (m.cardName || m.name || '')))); }
});

// the same log, turn 2: Poké Pad took nothing (with this hand it did so every time)
test('Poké Pad prende sempre un Pokémon, se nel mazzo ce n’è uno', () => {
  let seen = 0;
  for (const rng of [7932, 15851, 23770]) {
    const s = start([['Dreepy', 4], ['Dunsparce', 4]], { active: ["N's Zorua", 'Dunsparce'], bench: [["N's Zorua", "N's Zekrom", 'Munkidori'], ['Dreepy']] });
    handOf(s, 0, ['Poké Pad', "N's Zekrom", "N's Zoroark ex", 'Judge']); s.rng = rng;
    const q = turn(s).moves.filter(m => m.type === 'choose' && /senza Regola/.test(m.prompt)); seen += q.length;
    assert.ok(q.every(m => m.picks.length === 1), JSON.stringify(q.map(m => m.picksNames)));
  }
  assert.ok(seen >= 3, `${seen} ricerche`);
});
