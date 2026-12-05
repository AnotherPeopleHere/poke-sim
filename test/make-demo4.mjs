// A saved game with Prism Tower in play and Pokémon Tools on both sides: node test/make-demo4.mjs > demo4.json
import { db, deckOf } from './helpers.js';
import { Game } from '../src/game.js';

const g = new Game(db, { decks: [deckOf([['Budew', 4], 'Prism Tower', "Hero's Cape", 'Air Balloon']), deckOf([['Mega Kangaskhan ex', 2], ['Budew', 4], 'Maximum Belt'])], names: ['Blu', 'Rosso'], seed: 5 });
const S = () => g.state, find = (p, zone, name) => S().players[p][zone].find(i => db.get(S().instances[i]).name === name);
const toHand = (p, name) => { const z = ['deck', 'prizes'].find(z => find(p, z, name)); if (z) g.do({ type: 'move', player: p, card: find(p, z, name), from: z, to: 'hand' }); return find(p, 'hand', name); };
g.do({ type: 'start', first: 0 });
g.do({ type: 'setActive', player: 0, card: toHand(0, 'Budew') });
g.do({ type: 'setActive', player: 1, card: toHand(1, 'Mega Kangaskhan ex') });
g.do({ type: 'bench', player: 0, card: toHand(0, 'Budew') });
g.do({ type: 'bench', player: 1, card: toHand(1, 'Budew') });
g.do({ type: 'ready' });
g.do({ type: 'endTurn' }); g.do({ type: 'playTrainer', card: toHand(1, 'Maximum Belt'), target: '1:active' }); g.do({ type: 'endTurn' });
g.do({ type: 'playTrainer', card: toHand(0, 'Prism Tower') });
g.do({ type: 'playTrainer', card: toHand(0, "Hero's Cape"), target: '0:active' });
g.do({ type: 'playTrainer', card: toHand(0, 'Air Balloon'), target: '0:bench:0' });
process.stdout.write(JSON.stringify({ game: g.toJSON(), meta: { decks: ['Budew', 'Mega Kangaskhan'], setupSide: 1 } }));
