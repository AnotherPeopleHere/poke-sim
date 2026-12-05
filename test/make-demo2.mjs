// A saved game where Blu's N's Zoroark ex can use Night Joker (N's Zekrom on the Bench): node test/make-demo2.mjs > demo2.json
import { db, deckOf } from './helpers.js';
import { Game } from '../src/game.js';

const g = new Game(db, { decks: [deckOf([["N's Zorua", 3], ["N's Zoroark ex", 2], ["N's Zekrom", 2], ['Darkness Energy', 8]]), deckOf([['Mega Kangaskhan ex', 2], ['Budew', 4]])], names: ['Blu', 'Rosso'], seed: 5 });
const S = () => g.state, find = (p, zone, name) => S().players[p][zone].find(i => db.get(S().instances[i]).name === name);
const toHand = (p, name) => { const z = ['deck', 'prizes'].find(z => find(p, z, name)); if (z) g.do({ type: 'move', player: p, card: find(p, z, name), from: z, to: 'hand' }); return find(p, 'hand', name); };
const energy = (p, ref, name) => { const z = ['deck', 'prizes'].find(z => find(p, z, name)); g.do({ type: 'move', player: p, card: find(p, z, name), from: z, to: 'attached', toTarget: ref }); };
g.do({ type: 'start', first: 0 });
g.do({ type: 'setActive', player: 0, card: toHand(0, "N's Zorua") });
g.do({ type: 'bench', player: 0, card: toHand(0, "N's Zekrom") });
g.do({ type: 'setActive', player: 1, card: toHand(1, 'Mega Kangaskhan ex') });
g.do({ type: 'bench', player: 1, card: toHand(1, 'Budew') });
g.do({ type: 'ready' });
g.do({ type: 'endTurn' }); g.do({ type: 'endTurn' });
g.do({ type: 'evolve', card: toHand(0, "N's Zoroark ex"), target: '0:active' });
energy(0, '0:active', 'Darkness Energy'); energy(0, '0:active', 'Darkness Energy');
process.stdout.write(JSON.stringify({ game: g.toJSON(), meta: { decks: ["N's Zoroark", 'Mega Kangaskhan'], setupSide: 1 } }));
