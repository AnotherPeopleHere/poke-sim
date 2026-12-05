// A saved game where Blu's Mew ex can use the attacks of the Benched Pokémon (Memory Helix): node test/make-demo5.mjs > demo5.json
import { db, deckOf } from './helpers.js';
import { Game } from '../src/game.js';

const g = new Game(db, { decks: [deckOf([['Mew ex', 2], ['Mega Kangaskhan ex', 2], ['Psychic Energy', 8]]), deckOf([['Mega Kangaskhan ex', 2], ['Budew', 4]])], names: ['Blu', 'Rosso'], seed: 5 });
const S = () => g.state, find = (p, zone, name) => S().players[p][zone].find(i => db.get(S().instances[i]).name === name);
const toHand = (p, name) => { const z = ['deck', 'prizes'].find(z => find(p, z, name)); if (z) g.do({ type: 'move', player: p, card: find(p, z, name), from: z, to: 'hand' }); return find(p, 'hand', name); };
const energy = (p, ref, name) => { const z = ['deck', 'prizes', 'hand'].find(z => find(p, z, name)); g.do({ type: 'move', player: p, card: find(p, z, name), from: z, to: 'attached', toTarget: ref }); };
g.do({ type: 'start', first: 0 });
g.do({ type: 'setActive', player: 0, card: toHand(0, 'Mew ex') });
g.do({ type: 'bench', player: 0, card: toHand(0, 'Mega Kangaskhan ex') });
g.do({ type: 'setActive', player: 1, card: toHand(1, 'Mega Kangaskhan ex') });
g.do({ type: 'ready' });
g.do({ type: 'endTurn' }); g.do({ type: 'endTurn' });
for (let k = 0; k < 3; k++) energy(0, '0:active', 'Psychic Energy');
process.stdout.write(JSON.stringify({ game: g.toJSON(), meta: { decks: ['Mew', 'Mega Kangaskhan'], setupSide: 1 } }));
