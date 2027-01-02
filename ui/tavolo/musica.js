// The music of the graphic table. The pieces (brani.js) are original and are played note by note by the
// browser, with the instruments of strumenti.js: no audio file to load.
// It follows the Prize cards: one piece for the game, one when you are about to win, one when you are about to lose.
import { BRANI, spartito } from './brani.js';
import { orchestra, serve } from './strumenti.js';

export const POCHI = 2;   // “about to win”: this many Prize cards left, or fewer
// which piece a state of the game wants; io: the player it is played for (null: two players on one device, so nobody's side)
export function umore(s, io) {
  if (s.phase === 'over') return io == null || s.winner == null || s.winner === io ? 'vittoria' : 'sconfitta';
  if (s.phase !== 'play') return 'partita';
  const [a, b] = s.players.map(P => P.prizes.length);
  if (io == null) return Math.min(a, b) <= POCHI ? 'vicino' : 'partita';
  const mie = io ? b : a, sue = io ? a : b;
  return sue <= POCHI && sue <= mie ? 'pericolo' : mie <= POCHI ? 'vicino' : 'partita';
}

const PASSI = {}, passiDi = k => PASSI[k] ||= spartito(BRANI[k]);
const FORZA = { spenta: 0, bassa: .25, alta: .7 };
export function creaMusica() {
  let ctx = null, master = null, banda = null, voluto = null, brano = null, passo = 0, quando = 0, giro = 0, livello = 'spenta'; const pronti = new Set();
  // the recordings of a piece are made the first time it is wanted; until then the one before goes on. Then the others, for later
  const prepara = async k => { if (pronti.has(k)) return; await banda.prepara(serve(passiDi(k))); pronti.add(k); };
  let coda = Promise.resolve(); const chiedi = k => { coda = coda.then(() => giro ? prepara(k) : null).catch(e => console.warn('musica', e)); };
  function avanti() {
    if (quando < ctx.currentTime) quando = ctx.currentTime + .05;   // after a stop: go on from now
    while (quando < ctx.currentTime + .25) {
      // another piece starts with a bar, so that the change falls in time; at the end of the game it does not wait
      const finita = voluto === 'vittoria' || voluto === 'sconfitta';
      if (voluto !== brano && pronti.has(voluto) && (!brano || passo % 16 === 0 || finita && passo % 4 === 0)) { brano = voluto; passo = 0; }
      if (!brano) return;
      const B = BRANI[brano], P = passiDi(brano), sedicesimo = 15 / B.bpm;
      if (passo >= P.length && !B.unaVolta) passo = (B.daCapo || 0) * 16;   // the introduction is played only once
      for (const n of P[passo] || []) banda.suona(n, quando, sedicesimo);
      passo++; quando += sedicesimo;
    }
  }
  function regola() {
    const attiva = !!voluto && livello !== 'spenta';
    if (attiva && !ctx) { const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return; ctx = new C(); master = ctx.createGain(); master.connect(ctx.destination); banda = orchestra(ctx, master); }
    if (!ctx) return;
    master.gain.setTargetAtTime(attiva ? FORZA[livello] : 0, ctx.currentTime, .08);
    if (attiva && !giro) { giro = setInterval(avanti, 60); } else if (!attiva && giro) { clearInterval(giro); giro = 0; brano = null; }
    if (attiva) for (const k of [voluto, ...Object.keys(BRANI)]) if (!pronti.has(k)) chiedi(k);
    sveglia();
  }
  // a browser lets a page play only after a tap, and a page nobody is looking at must be silent
  function sveglia() { if (!ctx) return; if (giro && !document.hidden) { if (ctx.state !== 'running') ctx.resume().catch(() => { }); } else if (ctx.state === 'running') ctx.suspend().catch(() => { }); }
  for (const e of ['pointerup', 'keydown', 'visibilitychange']) document.addEventListener(e, sveglia, true);
  return {
    volume(l) { if (l !== livello) { livello = l; regola(); } },
    per(u) { if (u !== voluto) { voluto = u; regola(); } },   // null: silence
    stato: () => ({ brano, livello, suona: !!giro && ctx?.state === 'running' }),
  };
}
