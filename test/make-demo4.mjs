// A saved game with Prism Tower in play, usable by Blu (Stadium use button): node test/make-demo4.mjs > demo4.json
import { db, deckOf } from './helpers.js';
import { Game } from '../src/game.js';

const g = new Game(db, { decks: [deckOf([['Budew', 4], 'Prism Tower', "Hero's Cape"]), deckOf([['Mega Kangaskhan ex', 2], ['Budew', 4]])], names: ['Blu', 'Rosso'], seed: 5 });
const S = () => g.state, find = (p, zone, name) => S().players[p][zone].find(i => db.get(S().instances[i]).name === name);
const toHand = (p, name) => { const z = ['deck', 'prizes'].find(z => find(p, z, name)); if (z) g.do({ type: 'move', player: p, card: find(p, z, name), from: z, to: 'hand' }); return find(p, 'hand', name); };
g.do({ type: 'start', first: 0 });
g.do({ type: 'setActive', player: 0, card: toHand(0, 'Budew') });
g.do({ type: 'setActive', player: 1, card: toHand(1, 'Mega Kangaskhan ex') });
g.do({ type: 'ready' });
g.do({ type: 'endTurn' }); g.do({ type: 'endTurn' });
g.do({ type: 'playTrainer', card: toHand(0, 'Prism Tower') });
g.do({ type: 'playTrainer', card: toHand(0, "Hero's Cape"), target: '0:active' });
process.stdout.write(JSON.stringify({ game: g.toJSON(), meta: { decks: ['Budew', 'Mega Kangaskhan'], setupSide: 1 } }));
