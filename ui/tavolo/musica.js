// The music of the graphic table. The pieces are original and are played note by note by the browser: no audio file to load.
// It follows the Prize cards: one piece for the game, one when you are about to win, one when you are about to lose.
// The pieces and umore() are pure; creaMusica() is the only part that makes sound.
import { next } from '../../src/rng.js';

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

// Each bar is 8 eighths: a note, “-” holds the one before, “.” is silence. accordi: one chord for each bar; the bass and the
// arpeggio are made from it. x in the drums is a hit.
export const BRANI = {
  partita: { bpm: 132, accordi: 'Am F G Em Am F G Am F G Em Am F G E E',
    canto: `A4 - E5 - D5 C5 D5 E5 | C5 - A4 - C5 D5 C5 A4 | B4 - D5 - G5 - F5 D5 | E5 - - - B4 C5 D5 B4
      | A4 - E5 - D5 C5 D5 E5 | F5 - E5 - C5 - A4 C5 | D5 - G5 - F5 E5 D5 B4 | C5 B4 A4 - - - . .
      | F5 - - C5 F5 - G5 A5 | G5 - - D5 G5 - A5 B5 | G5 - E5 - B4 - E5 G5 | A5 - G5 E5 C5 - - -
      | A5 - F5 - C5 F5 A5 G5 | G5 - D5 - B4 D5 G5 F5 | E5 - G#5 - B5 - G#5 E5 | E5 - - - . . E4 G#4`,
    cassa: 'x..xx...', rullante: '..x...x.', piatto: 'x.xxx.xx' },
  vicino: { bpm: 152, accordi: 'C G Am F C G F G',
    canto: `G4 C5 E5 - D5 C5 E5 G5 | D5 - B4 - G4 B4 D5 G5 | E5 - C5 - A4 C5 E5 A5 | A5 - G5 F5 E5 - C5 -
      | G5 - - E5 G5 - C6 - | B5 - A5 G5 D5 - G5 - | A5 - F5 A5 C6 - A5 - | G5 - A5 - B5 - D6 -`,
    cassa: 'x.x.x.xx', rullante: '..x...x.', piatto: 'xxxxxxxx' },
  pericolo: { bpm: 168, accordi: 'Dm Dm Bb A Dm Gm Bb A',
    canto: `D5 . D5 . F5 E5 D5 C#5 | D5 . A4 . D5 E5 F5 E5 | D5 . D5 . F5 G5 F5 D5 | E5 - C#5 - A4 C#5 E5 -
      | A5 . A5 . G5 F5 E5 F5 | G5 - D5 - Bb4 D5 G5 F5 | F5 - D5 - Bb5 - A5 F5 | E5 - G5 - C#5 - E5 -`,
    allarme: 'A5 - G#5 - A5 - G#5 -', cassa: 'x.x.x.x.', rullante: '..x..xx.', piatto: 'xxxxxxxx' },
  vittoria: { bpm: 144, unaVolta: true, accordi: 'C F G C', canto: 'G4 G4 G4 C5 - E5 - G5 | A5 - F5 - A5 - C6 - | B5 - G5 - B5 - D6 - | C6 - - - - - - -', cassa: 'x...x...', rullante: '..x...xx', piatto: 'x.x.x.x.' },
  sconfitta: { bpm: 84, unaVolta: true, accordi: 'Am F Dm E', canto: 'E5 - D5 - C5 - B4 - | C5 - A4 - F4 - A4 - | D5 - C5 - A4 - F4 - | E4 - - - - - - -', cassa: 'x.......', rullante: '........', piatto: '........' },
};
const SCALA = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function altezza(nota) {   // “C#5” → its number, as in MIDI
  const m = /^([A-G])([#b]?)(\d)$/.exec(nota); if (!m) throw new Error(`nota sconosciuta: ${nota}`);
  return 12 * (+m[3] + 1) + SCALA[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
const leggiRiga = riga => { const t = riga.trim().split(/[\s|]+/), out = []; t.forEach((x, i) => { if (x === '-') { if (out.length) out.at(-1).lunga++; } else if (x !== '.') out.push({ passo: i, alta: altezza(x), lunga: 1 }); }); return out; };
// a piece as a list of hits for each eighth: { voce, alta, lunga }
export function spartito(b) {
  const accordi = b.accordi.split(' '), passi = Array.from({ length: accordi.length * 8 }, () => []), metti = (voce, { passo, alta, lunga }) => passi[passo].push({ voce, alta, lunga });
  leggiRiga(b.canto).forEach(n => metti('canto', n));
  accordi.forEach((a, k) => { const [, r, minore] = /^([A-G][#b]?)(m?)$/.exec(a), base = altezza(`${r}2`), tre = [0, minore ? 3 : 4, 7, 12];
    for (let i = 0; i < 8; i++) { const passo = k * 8 + i;
      metti('basso', { passo, alta: base + (i % 4 === 3 ? 12 : i === 6 ? 7 : 0), lunga: 1 }); metti('arpa', { passo, alta: base + 24 + tre[[0, 2, 1, 3, 2, 1, 3, 2][i]], lunga: 1 });
      for (const v of ['cassa', 'rullante', 'piatto']) if (b[v][i] === 'x') metti(v, { passo, lunga: 1 }); }
    if (b.allarme) leggiRiga(b.allarme).forEach(n => metti('allarme', { ...n, passo: n.passo + k * 8 })); });
  return passi;
}
const PASSI = Object.fromEntries(Object.entries(BRANI).map(([k, b]) => [k, spartito(b)]));

// the instruments, on any audio context (also one that only records, for the checks)
export function strumenti(ctx, uscita) {
  const filtro = ctx.createBiquadFilter(); filtro.type = 'lowpass'; filtro.frequency.value = 5200; filtro.connect(uscita);
  const soffio = ctx.createBuffer(1, ctx.sampleRate * .3, ctx.sampleRate), d = soffio.getChannelData(0); let seme = 11; for (let i = 0; i < d.length; i++) { const r = next(seme); seme = r.seed; d[i] = r.value * 2 - 1; }
  const VOCI = { canto: ['square', .15, .92], basso: ['triangle', .34, .8], arpa: ['square', .045, .5], allarme: ['square', .04, .7] };
  const volume = (t, v, dur) => { const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .006); g.gain.exponentialRampToValueAtTime(v * .45, t + dur * .8); g.gain.linearRampToValueAtTime(0, t + dur); g.connect(filtro); return g; };
  return ({ voce, alta, lunga }, t, ottavo) => {
    if (VOCI[voce]) { const [tipo, v, quanto] = VOCI[voce], dur = lunga * ottavo * quanto, o = ctx.createOscillator(); o.type = tipo; o.frequency.value = 440 * 2 ** ((alta - 69) / 12); o.connect(volume(t, v, dur)); o.start(t); o.stop(t + dur + .02); return; }
    if (voce === 'cassa') { const o = ctx.createOscillator(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + .12); o.connect(volume(t, .5, .16)); o.start(t); o.stop(t + .2); return; }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), r = voce === 'rullante'; s.buffer = soffio; f.type = 'highpass'; f.frequency.value = r ? 1100 : 4200; s.connect(f); f.connect(volume(t, r ? .2 : .07, r ? .15 : .05)); s.start(t); s.stop(t + .28);
  };
}

const FORZA = { spenta: 0, bassa: .22, alta: .6 };
export function creaMusica() {
  let ctx = null, master = null, suona = null, voluto = null, brano = null, passo = 0, quando = 0, giro = 0, livello = 'spenta';
  function avanti() {
    if (quando < ctx.currentTime) quando = ctx.currentTime + .05;   // after a stop: go on from now
    while (quando < ctx.currentTime + .25) {
      // another piece starts with a bar, so that the change falls in time; the two of the end do not wait
      if (voluto !== brano && (!brano || passo % 8 === 0 || BRANI[voluto].unaVolta && passo % 2 === 0)) { brano = voluto; passo = 0; }
      const ottavo = 30 / BRANI[brano].bpm, P = PASSI[brano];
      if (passo < P.length || !BRANI[brano].unaVolta) for (const n of P[passo % P.length]) suona(n, quando, ottavo);
      passo++; quando += ottavo;
    }
  }
  function regola() {
    const serve = !!voluto && livello !== 'spenta';
    if (serve && !ctx) { const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return; ctx = new C(); master = ctx.createGain(); master.connect(ctx.destination); suona = strumenti(ctx, master); }
    if (!ctx) return;
    master.gain.setTargetAtTime(serve ? FORZA[livello] : 0, ctx.currentTime, .08);
    if (serve && !giro) { giro = setInterval(avanti, 60); avanti(); } else if (!serve && giro) { clearInterval(giro); giro = 0; brano = null; }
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
