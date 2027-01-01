// The plan of Dragapult ex: its own gameplay (Dreepy lines, Fire and Psychic on them, Darkness only for Munkidori),
// from the logs of the bot playing the deck.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, list, deckOf, A, play } from './helpers.js';
import { botMove, H } from '../src/bot.js';
import { DRAGAPULT } from '../src/plans/dragapult.js';
import { planFor } from '../src/plans/index.js';

const name = (s, i) => db.get(s.instances[i]).name;
const end = s => A(s, { type: 'endTurn' }).state;
// the Dragapult list against a deck of the opponent; turn 3, the Dragapult player to move
function start(opp, { active = ['Dreepy', 'Budew'], bench = [[], []] } = {}) {
  return end(end(play(list('dragapult').cards, deckOf(opp), { active, bench })));
}
// the hand of a player made of these cards (taken from the deck or the prizes), the rest back into the deck
function handOf(s, p, names) {
  const P = s.players[p]; P.deck.push(...P.hand); P.hand = [];
  for (const n of names) { let i = P.deck.find(x => name(s, x) === n);
    if (!i) { const k = P.prizes.findIndex(x => name(s, x) === n); if (k < 0) throw new Error('nel mazzo manca ' + n); i = P.prizes[k]; P.prizes[k] = P.deck.pop(); P.deck.push(i); }
    P.deck.splice(P.deck.indexOf(i), 1); P.hand.push(i); }
  return s;
}
let uid = 0;
const become = (s, sl, n) => { const i = 'd' + uid++; s.instances[i] = db.byName(n).id; sl.cards.push(i); return sl; };
// an Energy from the deck attached to a Pokémon (made up for the test)
const load = (s, sl, n) => { const i = 'd' + uid++; s.instances[i] = db.byName(n).id; sl.energy.push(i); };
function turn(s, p = 0) {
  const mem = {}, moves = [];
  for (let k = 0; k < 80 && s.phase === 'play'; k++) {
    const q = s.pending, who = q ? (q.type === 'choice' ? q.player : q.players[0]) : s.current;
    if (who !== p) break;
    const m = botMove(s, db, p, mem, { budget: 150 }); if (!m) break;
    moves.push({ ...m, cardName: m.card ? name(s, m.card) : undefined });
    s = A(s, m).state;
    if (m.type === 'endTurn' || m.type === 'attack') break;
  }
  return { s, moves };
}

test('Dragapult: il piano riconosce la lista e sceglie di iniziare', () => {
  const names = new Set(list('dragapult').cards.map(id => db.get(id).name));
  assert.equal(planFor(names), DRAGAPULT);
  assert.equal(DRAGAPULT.goFirst(), true);
});

test('Dragapult: la prima Energia va su Dreepy, non su Munkidori', () => {
  let s = start([['Budew', 4]], { active: ['Munkidori', 'Budew'], bench: [['Dreepy'], []] });
  handOf(s, 0, ['Psychic Energy']); const e = s.players[0].hand[0];
  assert.equal(DRAGAPULT.skip(s, db, 0, { type: 'attachEnergy', card: e, target: '0:active' }, H), true);
  assert.equal(DRAGAPULT.skip(s, db, 0, { type: 'attachEnergy', card: e, target: '0:bench:0' }, H), false);
  const { moves } = turn(s), at = moves.find(m => m.type === 'attachEnergy');
  assert.ok(at, 'ha assegnato l’Energia'); assert.equal(at.target, '0:bench:0');
});

test('Dragapult: Darkness solo su Munkidori (una), e una linea prende il tipo che le manca', () => {
  let s = start([['Budew', 4]], { active: ['Dreepy', 'Budew'], bench: [['Munkidori', 'Dreepy'], []] });
  handOf(s, 0, ['Darkness Energy', 'Fire Energy', 'Psychic Energy']); const [dark, fire, psy] = s.players[0].hand;
  const skip = (e, t) => DRAGAPULT.skip(s, db, 0, { type: 'attachEnergy', card: e, target: t }, H);
  assert.equal(skip(dark, '0:active'), true);
  assert.equal(skip(dark, '0:bench:0'), false);
  load(s, s.players[0].bench[0], 'Darkness Energy');
  assert.equal(skip(dark, '0:bench:0'), true);   // one Darkness is enough for Adrena-Brain
  load(s, s.players[0].active, 'Fire Energy');
  assert.equal(skip(fire, '0:active'), true);    // Fire again: Phantom Dive needs Psychic
  assert.equal(skip(psy, '0:active'), false);
});

test('Dragapult: Risky Ruins aspetta finché i nostri Dreepy sono in panchina', () => {
  let s = start([['Budew', 4]], { active: ['Dreepy', 'Budew'] });
  handOf(s, 0, ['Risky Ruins', 'Dreepy']); const ruins = db.byName('Risky Ruins');
  assert.equal(DRAGAPULT.hold(s, db, 0, ruins, H), true);
  // three lines in play and no Basic Pokémon left in the hand: now it hurts only the opponent
  s = start([['Budew', 4]], { active: ['Dreepy', 'Budew'], bench: [['Dreepy', 'Dreepy'], []] });
  handOf(s, 0, ['Risky Ruins']);
  assert.equal(DRAGAPULT.hold(s, db, 0, ruins, H), false);
});

test('Dragapult: Ultra Ball non scarta due Drakloak per prenderne un terzo', () => {
  let s = start([['Budew', 4]], { active: ['Dreepy', 'Budew'], bench: [['Dreepy'], []] });
  handOf(s, 0, ['Ultra Ball', 'Drakloak', 'Drakloak']);
  assert.equal(DRAGAPULT.hold(s, db, 0, db.byName('Ultra Ball'), H), true);
  handOf(s, 0, ['Ultra Ball', 'Crushing Hammer', 'Risky Ruins']);
  assert.equal(DRAGAPULT.hold(s, db, 0, db.byName('Ultra Ball'), H), false);
});

test('Dragapult: Dreepy prima di tutto finché le linee sono meno di due; Dragapult ex non si scarta con un Drakloak in gioco', () => {
  let s = start([['Budew', 4]], { active: ['Budew', 'Budew'] });
  handOf(s, 0, []);
  const w = n => DRAGAPULT.want(s, db, 0, db.byName(n), H);
  for (const n of ['Munkidori', 'Meowth ex', 'Dunsparce', 'Night Stretcher']) assert.ok(w('Dreepy') > w(n), `Dreepy ${w('Dreepy')} contro ${n} ${w(n)}`);
  s = start([['Budew', 4]], { active: ['Dreepy', 'Budew'] }); become(s, s.players[0].active, 'Drakloak');
  handOf(s, 0, []);
  assert.ok(w('Dragapult ex') >= 9, String(w('Dragapult ex')));
});

test('Dragapult: Budew vale come attivo all’inizio, non dopo con un Dragapult ex carico', () => {
  let s = start([['Budew', 4]], { active: ['Dreepy', 'Budew'], bench: [['Budew'], []] });
  assert.equal(DRAGAPULT.activeBonus(s, db, 0, '0:bench:0', H), 80);
  s.turn = 10; const d = s.players[0].active; become(s, d, 'Drakloak'); become(s, d, 'Dragapult ex');
  load(s, d, 'Fire Energy'); load(s, d, 'Psychic Energy');
  assert.equal(DRAGAPULT.activeBonus(s, db, 0, '0:bench:0', H), undefined);
});

test('Dragapult: con lo stesso KO usa Phantom Dive, non Jet Headbutt (i segnalini in panchina contano)', () => {
  let s = start([['Budew', 4]], { active: ['Dreepy', 'Budew'], bench: [[], ['Budew']] });
  const a = s.players[0].active; become(s, a, 'Drakloak'); become(s, a, 'Dragapult ex'); load(s, a, 'Fire Energy'); load(s, a, 'Psychic Energy');
  handOf(s, 0, []);
  const { moves } = turn(s), at = moves.find(m => m.type === 'attack');
  assert.ok(at, 'ha attaccato'); assert.equal(at.name, 'Phantom Dive');
});

test('Dragapult: Fezandipiti ex bloccato in attivo prende l’Energia per ritirarsi verso Dragapult ex carico', () => {
  let s = start([['Budew', 4]], { active: ['Fezandipiti ex', 'Budew'], bench: [['Dreepy'], ['Budew']] });
  const b = s.players[0].bench[0]; become(s, b, 'Drakloak'); become(s, b, 'Dragapult ex'); load(s, b, 'Fire Energy'); load(s, b, 'Psychic Energy');
  handOf(s, 0, ['Psychic Energy']);
  const { moves } = turn(s);
  const at = moves.find(m => m.type === 'attachEnergy'), rt = moves.find(m => m.type === 'retreat'), atk = moves.find(m => m.type === 'attack');
  assert.ok(at && at.target === '0:active', 'Energia su Fezandipiti ex'); assert.ok(rt, 'si è ritirato');
  assert.ok(atk && atk.name === 'Phantom Dive', 'Phantom Dive nello stesso turno: ' + moves.map(m => m.type + (m.name ? ' ' + m.name : '') + (m.cardName ? ' ' + m.cardName : '')).join(', '));
});

// a log of the group (20/12): both Drakloak evolved with no Energy, then nothing to attack with nor to search
test('l’ultimo Drakloak resta Drakloak (Recon Directive) finché c’è un Dragapult ex e lui non ha Energie', () => {
  let s = start([['Budew', 4]], { active: ['Dreepy', 'Budew'], bench: [['Dreepy'], []] });
  const P = s.players[0]; become(s, P.active, 'Drakloak'); become(s, P.active, 'Dragapult ex'); become(s, P.bench[0], 'Drakloak');
  const c = 'd' + uid++; s.instances[c] = db.byName('Dragapult ex').id; P.hand.push(c);
  const a = { type: 'evolve', card: c, target: '0:bench:0' };
  assert.equal(DRAGAPULT.skip(s, db, 0, a, H), true);
  load(s, P.bench[0], 'Fire Energy');
  assert.equal(DRAGAPULT.skip(s, db, 0, a, H), false, 'con un’Energia evolve: attacca prima');
});

// the log of 1/1 (a control deck with Talonflame ex against Dragapult)
const passTo = (s, t) => { while (s.turn < t) s = end(s); return s; };
const told = moves => JSON.stringify(moves.map(m => m.type + ':' + (m.cardName || m.name || '')));
test('Crushing Hammer resta in mano se l’avversario non ha Energie, si gioca appena ne ha una', () => {
  const s = start([['Mega Kangaskhan ex', 4]], { active: ['Munkidori', 'Mega Kangaskhan ex'], bench: [['Dreepy', 'Dreepy'], []] });
  handOf(s, 0, ['Crushing Hammer', 'Fire Energy']);
  const played = r => r.moves.some(m => m.cardName === 'Crushing Hammer');
  for (const level of [1, 2]) { let m = botMove(structuredClone(s), db, 0, {}, { level, budget: 150 }); assert.notEqual(m.card && name(s, m.card), 'Crushing Hammer'); }
  assert.ok(!played(turn(structuredClone(s))));
  load(s, s.players[1].active, 'Psychic Energy'); assert.ok(played(turn(s)));
});

test('Budew usa Itchy Pollen anche contro Spiky Energy, se andrebbe KO comunque', () => {
  const s = passTo(start([['Mega Kangaskhan ex', 4], ['Talonflame ex', 4]], { active: ['Budew', 'Mega Kangaskhan ex'], bench: [['Dreepy', 'Dreepy'], []] }), 9);
  const T = s.players[1].active; become(s, T, 'Talonflame ex'); T.cards = T.cards.slice(-1); load(s, T, 'Spiky Energy'); load(s, T, 'Mist Energy');
  handOf(s, 0, []); const { moves } = turn(s);
  assert.equal(moves.at(-1).name, 'Itchy Pollen', told(moves));
});

test('Meowth ex non va in panchina dopo l’Aiuto del turno, né con Team Rocket’s Watchtower in gioco', () => {
  const make = () => { const s = passTo(start([['Mega Kangaskhan ex', 4]], { active: ['Dreepy', 'Mega Kangaskhan ex'], bench: [['Dreepy'], []] }), 9); return handOf(s, 0, ['Meowth ex', 'Night Stretcher']); };
  const benched = s => { const { moves } = turn(s); return moves.some(m => m.type === 'bench' && m.cardName === 'Meowth ex'); };
  const a = make(); a.players[0].used.supporter = true; assert.ok(!benched(a), 'dopo l’Aiuto');
  const b = make(); b.instances.tower = db.byName("Team Rocket's Watchtower").id; b.stadium = { card: 'tower', owner: 1 }; assert.ok(!benched(b), 'con Watchtower');
  assert.ok(benched(make()), 'con la mano senza Aiuto invece sì');
});

// the second log of 1/1
test('con un premio da prendere i segnalini di Phantom Dive vanno su chi è più vicino al KO, non su un Pokémon ex', () => {
  const s = passTo(start([['Mega Kangaskhan ex', 4], ['Fezandipiti ex', 4], ['Patrat', 2]], { active: ['Dreepy', 'Mega Kangaskhan ex'], bench: [['Dreepy'], ['Fezandipiti ex', 'Patrat']] }), 9);
  const a = s.players[0].active; become(s, a, 'Drakloak'); become(s, a, 'Dragapult ex'); load(s, a, 'Fire Energy'); load(s, a, 'Psychic Energy');
  const pat = s.players[1].bench[1]; s.instances.cri = 'Patrat|CRI 70'; pat.cards = ['cri'];
  const counters = prizes => { let t = structuredClone(s); t.players[0].prizes.splice(prizes); handOf(t, 0, []); t = A(t, { type: 'attack', name: 'Phantom Dive' }).state;
    for (let k = 0; k < 9 && t.pending && t.pending.kind !== 'spread'; k++) t = A(t, botMove(t, db, 0, {})).state;
    return botMove(t, db, 0, {}).picks; };
  assert.ok(counters(1).every(r => r === '1:bench:1'), 'con un premio: Patrat');
  assert.ok(counters(6).every(r => r === '1:bench:0'), 'con sei premi: il Pokémon ex');
});

test('Drakloak non va in attivo per scelta se in questo turno non attacca', () => {
  const s = passTo(start([['Mega Kangaskhan ex', 4]], { active: ['Dunsparce', 'Mega Kangaskhan ex'], bench: [['Dreepy'], []] }), 9);
  become(s, s.players[0].bench[0], 'Drakloak'); load(s, s.players[0].bench[0], 'Psychic Energy');
  const r = { type: 'retreat', bench: 0, energies: [] };
  assert.ok(DRAGAPULT.skip(s, db, 0, r, H));
  load(s, s.players[0].bench[0], 'Fire Energy'); assert.ok(!DRAGAPULT.skip(s, db, 0, r, H), 'se attacca sì');
});

// the note of the group on the first log: an Energy on Munkidori is not always wrong, it depends on the Energy left
test('Munkidori bloccato in attivo prende un’Energia che avanza e lascia il posto a Budew', () => {
  const make = f => { const s = passTo(start([['Mega Kangaskhan ex', 4]], { active: ['Munkidori', 'Mega Kangaskhan ex'], bench: [['Dreepy', 'Dreepy', 'Budew'], []] }), 5); handOf(s, 0, ['Fire Energy']); if (f) f(s); return turn(s).moves; };
  const to = ms => (ms.find(m => m.type === 'attachEnergy') || {}).target;
  const a = make(); assert.equal(to(a), '0:active', told(a)); assert.equal(a.at(-1).name, 'Itchy Pollen', told(a));
  assert.notEqual(to(make(s => load(s, s.players[0].bench[0], 'Psychic Energy'))), '0:active', 'quando completa una linea va lì');
  assert.notEqual(to(make(s => become(s, s.players[0].bench[0], 'Drakloak'))), '0:active', 'con un Drakloak in gioco va lì');
  assert.notEqual(to(make(s => { for (const z of ['deck', 'prizes']) s.players[0][z] = s.players[0][z].filter(i => !/^(Fire|Psychic) Energy/.test(name(s, i))); })), '0:active', 'con le ultime Energie no');
});
