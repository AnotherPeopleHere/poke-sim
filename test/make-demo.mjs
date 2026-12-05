// Builds a saved game at an interesting moment (for trying the table by hand): Blu has Dragapult ex ready to attack and a
// Munkidori with a Darkness Energy on the Bench, Rosso has two Pokémon on the Bench. Prints the JSON the simulator saves.
//   node test/make-demo.mjs > demo.json
import { db, deckOf } from './helpers.js';
import { Game } from '../src/game.js';

const blu = deckOf([['Dreepy', 2], ['Drakloak', 2], ['Dragapult ex', 2], ['Munkidori', 2], ['Fire Energy', 6], ['Darkness Energy', 4]]);
const rosso = deckOf([['Budew', 4], ['Munkidori', 4]]);
const g = new Game(db, { decks: [blu, rosso], names: ['Blu', 'Rosso'], seed: 11 });
const S = () => g.state, find = (p, zone, name) => S().players[p][zone].find(i => db.get(S().instances[i]).name === name);
const toHand = (p, name) => { const z = ['deck', 'prizes'].find(z => find(p, z, name)); if (z) g.do({ type: 'move', player: p, card: find(p, z, name), from: z, to: 'hand' }); return find(p, 'hand', name); };
const energy = (p, ref, name) => { const z = ['deck', 'prizes'].find(z => find(p, z, name)); g.do({ type: 'move', player: p, card: find(p, z, name), from: z, to: 'attached', toTarget: ref }); };
g.do({ type: 'start', first: 0 });
g.do({ type: 'setActive', player: 0, card: toHand(0, 'Dreepy') });
g.do({ type: 'bench', player: 0, card: toHand(0, 'Munkidori') });
g.do({ type: 'setActive', player: 1, card: toHand(1, 'Budew') });
g.do({ type: 'bench', player: 1, card: toHand(1, 'Munkidori') });
g.do({ type: 'bench', player: 1, card: toHand(1, 'Budew') });
g.do({ type: 'ready' });
g.do({ type: 'endTurn' }); g.do({ type: 'endTurn' });
g.do({ type: 'evolve', card: toHand(0, 'Drakloak'), target: '0:active' });
g.do({ type: 'endTurn' }); g.do({ type: 'endTurn' });
g.do({ type: 'evolve', card: toHand(0, 'Dragapult ex'), target: '0:active' });
energy(0, '0:active', 'Fire Energy'); energy(0, '0:active', 'Psychic Energy'); energy(0, '0:bench:0', 'Darkness Energy');
S().players[0].active && 0;
process.stdout.write(JSON.stringify({ game: g.toJSON(), meta: { decks: ['Dragapult', 'Budew Munkidori'], setupSide: 1 } }));
