// The rules of the bot with no plan for its deck (Crustle): from the logs of the group.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db, deckOf, find, A, give, play } from './helpers.js';
import { botMove } from '../src/bot.js';

const nameOf = (s, i) => db.get(s.instances[i]).name;
const end = s => A(s, { type: 'endTurn' }).state;
function at(d0, d1, active, bench = [[], []]) { return end(end(play(deckOf(d0), deckOf(d1), { active, bench }))); }
function pull(s, p, name) { for (const z of ['deck', 'hand', 'prizes', 'discard']) { const i = find(s, p, z, name); if (i) { s.players[p][z].splice(s.players[p][z].indexOf(i), 1); return i; } } throw new Error('non trovo ' + name); }
const stadium = (s, name) => { const i = 'st' + Object.keys(s.instances).length; s.instances[i] = db.byName(name).id; s.stadium = { card: i, owner: 0 }; return s; };
// the bot plays its turn (level 1) until it attacks or ends it; the moves made
function turn(s) { const mem = {}, moves = [];
  for (let k = 0; k < 60 && s.phase === 'play' && s.current === 0; k++) { const m = botMove(s, db, 0, mem, { level: 1 }); if (!m) break; moves.push(m); s = A(s, m).state; if (m.type === 'attack' || m.type === 'endTurn') break; }
  return moves; }

// a log against Crustle (21/12, turn 24): Lumiose City (the turn ends) instead of Azurill's Bouncy-Bounce Charge (free)
test('bot: Lumiose City (il turno finisce) non al posto di un attacco', () => {
  let s = at([['Azurill', 2], ['Dwebble', 3], ['Mega Kangaskhan ex', 2], ['Spiky Energy', 6]], [['Budew', 4]], ['Azurill', 'Budew'], [['Dwebble'], []]);
  stadium(s, 'Lumiose City');
  const moves = turn(s);
  assert.ok(!moves.some(m => m.type === 'useStadium'), JSON.stringify(moves));
  assert.equal(moves.at(-1).type, 'attack');
});

// turns 12–18: Mega Kangaskhan ex stuck in the Active Spot (Retreat 3, one Energy), and Team Rocket's Petrel took a Petrel
test('bot: Petrel non prende un altro Petrel, e con l’attivo bloccato prende Switch', () => {
  let s = at([['Mega Kangaskhan ex', 2], ['Crustle', 2], ['Dwebble', 2], ["Team Rocket's Petrel", 3], 'Switch', ['Jumbo Ice Cream', 2], ['Spiky Energy', 6]], [['Budew', 4]], ['Mega Kangaskhan ex', 'Budew'], [['Dwebble'], []]);
  s.players[0].active.energy.push(pull(s, 0, 'Spiky Energy'));
  s.players[0].used.energy = true;
  s = A(s, { type: 'playTrainer', card: give(s, 0, "Team Rocket's Petrel") }).state;
  const m = botMove(s, db, 0, {}, { level: 1 });
  assert.equal(nameOf(s, m.picks[0]), 'Switch');
});
