// the famous lists: the first 8 of the big tournaments, from the files of Poke Report
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createDb } from '../src/cards.js';
import { parseList, rowsToList, validateDeck } from '../src/deck.js';

test('una lista dei tornei diventa testo', () => {
  assert.equal(rowsToList(['4|Dreepy|TWM|128|pokemon', '2|Boss\'s Orders|MEG|114|trainer', '3|Psychic Energy|||energy']), "4 Dreepy TWM 128\n2 Boss's Orders MEG 114\n3 Psychic Energy");
});
const D = new URL('../../poke-report/data/', import.meta.url), has = existsSync(new URL('tourneys.json', D));
test('i primi 8 dei grandi tornei hanno una lista valida', { skip: !has && 'dati di Poke Report non trovati' }, () => {
  const read = f => JSON.parse(readFileSync(new URL(f, D))), db = createDb(read('cards.json'));
  for (const t of read('tourneys.json')) {
    const rows = read(`tours/reg-${t.url.split('/').pop()}.json`).rows;
    for (const x of t.top) {
      const row = rows.find(y => y[0] === x.rank && y[1] === x.player);
      assert.ok(row && row[5], `${t.name}: manca la lista di ${x.player}`);
      const d = parseList(rowsToList(row[5]), db);
      assert.deepEqual([d.unknown, validateDeck(d.cards, db)], [[], []], `${t.name}, ${x.rank}°`);
    }
  }
});
