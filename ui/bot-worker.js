// The bot thinks here, apart from the page: the board, the animations and the buttons stay smooth while it tries its moves.
// The page sends the cards once ('init'), then a position at a time ('move'); the answer is the move and the bot's notes (mem).
import { createDb } from '../src/cards.js';
import { botMove } from '../src/bot.js';
let db = null;
self.onmessage = e => {
  const d = e.data;
  if (d.type === 'init') { db = createDb(d.pool); return; }
  if (d.type !== 'move') return;
  let m = null, err = null;
  try { m = botMove(d.state, db, d.p, d.mem, d.opts); } catch (x) { err = String((x && x.message) || x); }
  self.postMessage({ id: d.id, m, mem: d.mem, err });
};
