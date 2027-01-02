// The game shown by the graphic prototype: a real game of the engine, brought to an interesting moment with its own moves
// (nothing is written by hand in the state). Blu is about to draw; then Energy, Phantom Dive, Knock Out and prizes.
import { Game } from '../src/game.js';

const MAZZI = [
  [['Dragapult ex', 3], ['Dreepy', 6], ['Drakloak', 4], ['Munkidori', 2], ['Ultra Ball', 4], ["Boss's Orders", 3], ['Night Stretcher', 3], ['Fire Energy', 15], ['Psychic Energy', 20]],
  [["N's Zorua", 8], ["N's Zoroark ex", 4], ['Munkidori', 2], ['Pecharunt ex', 2], ['Ultra Ball', 4], ["Boss's Orders", 3], ['Darkness Energy', 37]],
];

export function creaScena(db, seed = 23) {
  const mazzo = righe => righe.flatMap(([nome, n]) => {
    const c = db.byName(nome); if (!c) throw new Error(`Carta non trovata: ${nome}`);
    return Array(n).fill(c.id);
  });
  const g = new Game(db, { decks: MAZZI.map(mazzo), names: ['Blu', 'Rosso'], seed });
  const S = () => g.state, nome = i => db.get(S().instances[i]).name;
  // a card into the hand, from wherever it is
  const inMano = (p, n) => {
    const P = S().players[p], h = P.hand.find(i => nome(i) === n); if (h) return h;
    const z = ['deck', 'prizes'].find(z => P[z].some(i => nome(i) === n)), iid = P[z].find(i => nome(i) === n);
    g.do({ type: 'move', player: p, card: iid, from: z, to: 'hand' }); return iid;
  };
  const fine = () => g.do({ type: 'endTurn' });
  const energia = (p, n, target) => g.do({ type: 'attachEnergy', card: inMano(p, n), target });

  g.do({ type: 'start', first: 0 });
  g.do({ type: 'setActive', player: 0, card: inMano(0, 'Dreepy') });
  for (const n of ['Munkidori', 'Dreepy']) g.do({ type: 'bench', player: 0, card: inMano(0, n) });
  g.do({ type: 'setActive', player: 1, card: inMano(1, "N's Zorua") });
  for (const n of ['Munkidori', "N's Zorua", 'Pecharunt ex']) g.do({ type: 'bench', player: 1, card: inMano(1, n) });
  g.do({ type: 'ready' });
  energia(0, 'Psychic Energy', '0:active'); fine();
  energia(1, 'Darkness Energy', '1:active'); fine();
  g.do({ type: 'evolve', card: inMano(0, 'Drakloak'), target: '0:active' }); fine();
  g.do({ type: 'evolve', card: inMano(1, "N's Zoroark ex"), target: '1:active' });
  energia(1, 'Darkness Energy', '1:active'); fine();
  g.do({ type: 'evolve', card: inMano(0, 'Dragapult ex'), target: '0:active' }); inMano(0, 'Fire Energy'); fine();
  g.do({ type: 'damage', target: '1:active', amount: 80 });
  const inizio = g.cursor;

  // the moves of the demo, one button each; azione() is read when the move is made
  const passi = [
    { nome: 'Pesca', azione: () => ({ type: 'endTurn' }) },
    { nome: 'Assegna Energia', azione: () => ({ type: 'attachEnergy', card: S().players[0].hand.find(i => nome(i) === 'Fire Energy'), target: '0:active' }) },
    { nome: 'Phantom Dive', azione: () => ({ type: 'attack', name: 'Phantom Dive' }) },
    { nome: 'Distribuisci i segnalini', azione: () => ({ type: 'choose', picks: ['1:bench:0', '1:bench:1', '1:bench:0', '1:bench:1', '1:bench:0', '1:bench:1'] }) },
    { nome: 'Rosso promuove', azione: () => ({ type: 'promote', player: 1, bench: 2 }) },
  ];
  return { g, inizio, passi };
}
