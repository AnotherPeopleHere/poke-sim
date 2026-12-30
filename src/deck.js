// Deck lists in the Pokémon TCG Live format, the one Poke Report exports and TCG Masters reads:
//   Pokémon: 17
//   4 N's Zorua JTG 97
//   ...
// Returns the cards (one id per copy) and the lines that could not be read.
import { isBasicEnergy, isAceSpec } from './cards.js';

export function parseList(text, db) {
  const cards = [], unknown = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim().replace(/^[*•\-–]+\s*/, '');
    if (!line) continue;
    if (/^(pok[eé]mon|trainers?|energy|allenatori|energia)\s*:?\s*\d*\s*$/i.test(line)) continue;
    if (/^total cards/i.test(line)) continue;
    const m = line.match(/^(\d+)\s*x?\s+(.+?)\s*$/i);
    if (!m) { unknown.push(line); continue; }
    const count = +m[1], rest = m[2];
    let card = null;
    const pm = rest.match(/^(.+?)\s+([A-Za-z0-9]{2,6}(?:-[A-Za-z0-9]{1,4})?)\s+([A-Za-z]{0,4}\d{1,4}[a-z]?)$/);
    if (pm) {
      const byPrint = db.byPrint(pm[2], pm[3]);
      card = byPrint && byPrint.name.toLowerCase() === pm[1].toLowerCase() ? byPrint : db.byName(pm[1]) || byPrint;
    }
    if (!card) card = db.byName(rest);
    if (!card) { unknown.push(line); continue; }
    for (let i = 0; i < count; i++) cards.push(card.id);
  }
  return { cards, unknown };
}

// the deck-building rules: 60 cards, at most 4 with the same name (basic Energy excluded), 1 ACE SPEC, at least 1 Basic
export function validateDeck(ids, db) {
  const problems = [], cards = ids.map(id => db.get(id));
  if (cards.length !== 60) problems.push(`il mazzo ha ${cards.length} carte invece di 60`);
  const byName = new Map();
  cards.forEach(c => { if (!isBasicEnergy(c)) byName.set(c.name, (byName.get(c.name) || 0) + 1); });
  byName.forEach((n, name) => { if (n > 4) problems.push(`${n} copie di ${name} (massimo 4)`); });
  const aces = cards.filter(isAceSpec).length;
  if (aces > 1) problems.push(`${aces} carte ACE SPEC (massimo 1)`);
  const radiant = cards.filter(c => /^Radiant /.test(c.name)).length;
  if (radiant > 1) problems.push(`${radiant} Pokémon Radiant (massimo 1)`);
  if (!cards.some(c => c.supertype === 'Pokemon' && c.subtypes.includes('Basic'))) problems.push('nessun Pokémon Base');
  return problems;
}

// a list as Poke Report keeps the ones of the tournaments ("4|Dreepy|TWM|128|pokemon"), in the text format above
export const rowsToList = rows => rows.map(x => { const [n, name, set, num] = x.split('|'); return `${n} ${name}${set ? ` ${set} ${num}` : ''}`; }).join('\n');
