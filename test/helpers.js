import { readFileSync } from 'node:fs';
import { createDb } from '../src/cards.js';
import { parseList } from '../src/deck.js';
export const db = createDb(JSON.parse(readFileSync(new URL('../data/cards.json', import.meta.url))));
export const list = name => parseList(readFileSync(new URL(`./decks/${name}.txt`, import.meta.url), 'utf8'), db);
// a deck made of given cards, padded to 60 with basic Energy
export function deckOf(names, pad = 'Psychic Energy') {
  const ids = [];
  for (const x of names) { const [n, k] = Array.isArray(x) ? x : [x, 1]; const c = db.byName(n); if (!c) throw new Error('carta ' + n); for (let i = 0; i < k; i++) ids.push(c.id); }
  while (ids.length < 60) ids.push(db.byName(pad).id);
  return ids;
}
// find a card in a zone by name
export const find = (s, p, zone, name) => s.players[p][zone].find(iid => db.get(s.instances[iid]).name === name);
