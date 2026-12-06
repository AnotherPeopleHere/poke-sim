// A saved game where Blu's Marnie's Grimmsnarl ex has just used Punk Up: the 3 Energy are to be shared out among Marnie's Pokémon
// node test/make-demo6.mjs > demo6.json
import { db, deckOf } from './helpers.js';
import { Game } from '../src/game.js';

const g = new Game(db, { decks: [deckOf([["Marnie's Impidimp", 3], ["Marnie's Morgrem", 2], ["Marnie's Grimmsnarl ex", 2], ['Darkness Energy', 10]]), deckOf([['Mega Kangaskhan ex', 2], ['Budew', 4]])], names: ['Blu', 'Rosso'], seed: 5 });
const S = () => g.state, find = (p, zone, name) => S().players[p][zone].find(i => db.get(S().instances[i]).name === name);
const toHand = (p, name) => { const z = ['deck', 'prizes'].find(z => find(p, z, name)); if (z) g.do({ type: 'move', player: p, card: find(p, z, name), from: z, to: 'hand' }); return find(p, 'hand', name); };
g.do({ type: 'start', first: 0 });
g.do({ type: 'setActive', player: 0, card: toHand(0, "Marnie's Impidimp") });
g.do({ type: 'bench', player: 0, card: toHand(0, "Marnie's Impidimp") });
g.do({ type: 'setActive', player: 1, card: toHand(1, 'Mega Kangaskhan ex') });
g.do({ type: 'ready' });
g.do({ type: 'endTurn' }); g.do({ type: 'endTurn' });
g.do({ type: 'evolve', card: toHand(0, "Marnie's Morgrem"), target: '0:active' });
g.do({ type: 'endTurn' }); g.do({ type: 'endTurn' });
g.do({ type: 'evolve', card: toHand(0, "Marnie's Grimmsnarl ex"), target: '0:active' });
g.do({ type: 'ability', target: '0:active', name: 'Punk Up' });
g.do({ type: 'choose', picks: S().pending.options.slice(0, 3) });
process.stdout.write(JSON.stringify({ game: g.toJSON(), meta: { decks: ['Marnie', 'Mega Kangaskhan'], setupSide: 1 } }));
