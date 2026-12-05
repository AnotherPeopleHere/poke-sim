import { readFileSync } from 'node:fs';
import { createDb } from '../src/cards.js';
import { parseList } from '../src/deck.js';
import assert from 'node:assert/strict';
import { newState, apply, RuleError } from '../src/engine.js';
export const db = createDb(JSON.parse(readFileSync(new URL('../data/cards.json', import.meta.url))));
export const list = name => parseList(readFileSync(new URL(`./decks/${name}.txt`, import.meta.url), 'utf8'), db);
// a deck made of given cards, padded to 60 with basic Energy
// the print of a card that has this Ability or attack (cards with the same name can be different cards)
export const withText = (name, what) => { const c = db.cardsNamed(name).find(c => [...c.abilities, ...c.attacks].some(x => x.name === what)); if (!c) throw new Error(`${name} con ${what}`); return c.id; };
export function deckOf(names, pad = 'Psychic Energy') {
  const ids = [];
  for (const x of names) { const [n, k] = Array.isArray(x) ? x : [x, 1]; const c = n.includes('|') ? db.get(n) : db.byName(n); if (!c) throw new Error('carta ' + n); for (let i = 0; i < k; i++) ids.push(c.id); }
  while (ids.length < 60) ids.push(db.byName(pad).id);
  return ids;
}
// find a card in a zone by name
export const find = (s, p, zone, name) => s.players[p][zone].find(iid => db.get(s.instances[iid]).name === name);

export const A = (s, a) => apply(s, a, db);
export const fails = (s, a, re) => assert.throws(() => A(s, a), e => e instanceof RuleError && (!re || re.test(e.message)), `doveva fallire: ${JSON.stringify(a)}`);
// move a card by name from the deck to the hand (to arrange a situation)
export const give = (s, p, name) => { const h = s.players[p].hand.find(i => db.get(s.instances[i]).name === name && !s._given?.includes(i)); if (h) { (s._given ||= []).push(h); return h; } const iid = find(s, p, 'deck', name); assert.ok(iid, `${name} nel mazzo`); s.players[p].deck.splice(s.players[p].deck.indexOf(iid), 1); s.players[p].hand.push(iid); (s._given ||= []).push(iid); return iid; };
export const hand = (s, p, name) => find(s, p, 'hand', name);

// a started game: both players with the given decks, Active and Bench chosen, ready, first player = 0
export function play(d0, d1, { active = [], bench = [[], []] } = {}) {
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

