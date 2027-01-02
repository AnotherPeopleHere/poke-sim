// The instruments, as in the consoles of the 16-bit age: each is a short recording at 32 kHz and 16 bits, played faster or slower to
// change its note, with an echo over everything. The recordings are computed here, so there is no file to load.
import { next } from '../../src/rng.js';

export const HZ = 32000;
const TAU = Math.PI * 2, hz = alta => 440 * 2 ** ((alta - 69) / 12);
const rumore = (() => { const a = new Float32Array(65536); let seme = 23; for (let i = 0; i < a.length; i++) { const r = next(seme); seme = r.seed; a[i] = r.value * 2 - 1; } return i => a[i & 65535]; })();
// one turn of a wave made of its harmonics, without those too high for the recording
const ciclo = (f, forza) => { const t = new Float32Array(2049); for (let k = 1; k * f < HZ * .44 && k < 60; k++) { const a = forza(k); if (a) for (let i = 0; i < 2049; i++) t[i] += a * Math.sin(TAU * k * i / 2048); } return t; };
const SEGA = k => 1 / k, QUADRA = k => k % 2 ? 1 / k : 0;
// voices a little out of tune with each other, a slow vibrato, a filter that opens and closes
function onda(f, sec, { forza = SEGA, scordate = [0], vib = 0, vibHz = 5.4, vibDa = .3, taglio, q = .8, soffio = 0 }) {
  const n = Math.round(sec * HZ), out = new Float32Array(n), t = ciclo(f, forza), fasi = scordate.map((_, i) => i * .37 % 1), passi = scordate.map(c => f * 2 ** (c / 1200) / HZ); let b = 0, m = 0;
  for (let i = 0; i < n; i++) { const s = i / HZ, v = 1 + vib * Math.min(1, Math.max(0, (s - vibDa) * 4)) * Math.sin(TAU * vibHz * s); let x = 0;
    for (let k = 0; k < fasi.length; k++) { fasi[k] = (fasi[k] + passi[k] * v) % 1; const p = fasi[k] * 2048, j = p | 0; x += t[j] + (t[j + 1] - t[j]) * (p - j); }
    x = x / fasi.length + soffio * rumore(i);
    if (taglio) { const c = 2 * Math.sin(Math.PI * Math.min(taglio(s), HZ * .15) / HZ); b += c * m; m += c * (x - b - q * m); x = b; }
    out[i] = x; }
  return out;
}
const parziali = (f, sec, P) => { const n = Math.round(sec * HZ), out = new Float32Array(n); for (const [r, a, d] of P) { if (f * r > HZ * .45) continue;
  const w = TAU * f * r / HZ, k = Math.exp(-1 / HZ / d), c = 2 * k * Math.cos(w), q = k * k; let y = 0, z = -a * Math.sin(w) / k; for (let i = 0; i < n; i++) { out[i] += y; const x = c * y - q * z; z = y; y = x; } } return out; };   // a damped sine, each sample from the two before it
function corda(f, sec, chiara) {   // a plucked string
  const n = Math.round(sec * HZ), out = new Float32Array(n), L = HZ / f - .5, N = Math.floor(L), fr = L - N, r = new Float32Array(N + 2); let p = 0; for (let i = 0; i < r.length; i++) { p += chiara * (rumore(i * 7) - p); r[i] = p; }
  const k = .998 - Math.min(.012, f / 120000); let at = 0; const g = i => r[((at - i) % r.length + r.length) % r.length];
  for (let i = 0; i < n; i++) { const a = g(N), c = g(N + 1), v = a + (c - a) * fr, u = k * (.5 * v + .5 * (g(N - 1) + (a - g(N - 1)) * fr)); at = (at + 1) % r.length; r[at] = u; out[i] = u; }
  return out;
}
function formanti(x, F) { const out = new Float32Array(x.length); for (const [f, a] of F) { const c = 2 * Math.sin(Math.PI * f / HZ); let b = 0, m = 0; for (let i = 0; i < x.length; i++) { b += c * m; const h = x[i] - b - .16 * m; m += c * h; out[i] += a * m; } } return out; }
const spinta = (x, k, f, alto) => { let b = 0, c = 0, d = 0; const t = 1 - Math.exp(-TAU * alto / HZ), r = 1 - Math.exp(-TAU * 60 / HZ); return inviluppo(x.map(v => { const y = Math.tanh(v * k); b += t * (y - b); c += t * (b - c); d += r * (c - d); return c - d; }), .004); };   // overdrive, then the cone of an amplifier
const inviluppo = (x, su, giu) => { for (let i = 0; i < x.length; i++) { const s = i / HZ; x[i] *= Math.min(1, s / su) * (giu ? Math.exp(-s / giu) : 1); } return x; };
const soffiata = (sec, giu, alto) => { const n = Math.round(sec * HZ), out = new Float32Array(n); let b = 0; for (let i = 0; i < n; i++) { const x = rumore(i); b += alto * (x - b); out[i] = (x - b) * Math.exp(-i / HZ / giu); } return out; };
const somma = (...X) => { const out = new Float32Array(Math.max(...X.map(x => x.length))); for (const x of X) x.forEach((v, i) => { out[i] += v; }); return out; }, per = (x, k) => x.map(v => v * k);
const pelle = (da, a, giu, sec) => { const n = Math.round(sec * HZ), out = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++) { const s = i / HZ; p += (a + (da - a) * Math.exp(-s / .03)) / HZ; out[i] = Math.sin(TAU * p) * Math.exp(-s / giu); } return out; };

// fa: the recording of a note. v: volume, pan: −1 left … 1 right, eco: how much goes to the echo, tiene: the note can be held (its end is
// repeated), coda: seconds to fade when it ends, corta: part of its length that is played
export const STRUMENTI = {
  ottoni: { v: .46, pan: .08, eco: .3, tiene: true, coda: .09, corta: .92, fa: f => inviluppo(onda(f, 1.5, { scordate: [-5, 4], vib: .0035, vibDa: .25, taglio: s => f * (1.5 + 6 * Math.min(1, s / .05)) * (.62 + .38 * Math.exp(-s / .2)) + 400, q: .7 }), .012) },
  corno: { v: .36, pan: -.28, eco: .4, tiene: true, coda: .14, corta: .96, fa: f => inviluppo(onda(f, 1.5, { scordate: [-4, 3], vib: .002, taglio: s => f * (1 + 2.6 * Math.min(1, s / .08)) + 250, q: .9 }), .03) },
  archi: { v: .26, pan: -.15, eco: .4, tiene: true, coda: .2, corta: 1, fa: f => inviluppo(onda(f, 1.5, { scordate: [-11, -4, 5, 10], vib: .003, vibDa: .1, taglio: () => Math.min(5200, f * 5 + 900), q: 1 }), .07) },
  spiccato: { v: .38, pan: -.38, eco: .25, coda: .05, fa: f => inviluppo(onda(f, .4, { scordate: [-9, 0, 8], taglio: s => 900 + f * 6 * Math.exp(-s / .09), q: .8 }), .004, .1) },
  pizzicato: { v: .55, pan: -.3, eco: .3, coda: .2, suona: true, fa: f => inviluppo(corda(f, .7, .5), .002, .16) },
  arpa: { v: .44, pan: .4, eco: .5, coda: .3, suona: true, fa: f => inviluppo(corda(f, 1.3, .6), .002, .5) },
  flauto: { v: .30, pan: .2, eco: .45, tiene: true, coda: .1, corta: .97, fa: f => inviluppo(onda(f, 1.5, { forza: k => [0, 1, .32, .14, .05, .02][k] || 0, vib: .005, vibDa: .22, soffio: .035, taglio: () => f * 5 + 800, q: 1.1 }), .035) },
  coro: { v: .30, pan: 0, eco: .5, tiene: true, coda: .25, corta: 1, fa: f => inviluppo(formanti(onda(f, 1.5, { scordate: [-9, -2, 7], vib: .004, vibDa: 0, soffio: .02 }), [[Math.max(680, f), 1], [1120, .6], [2600, .22]]), .09) },
  marimba: { v: .42, pan: .35, eco: .35, coda: .2, suona: true, fa: f => inviluppo(parziali(f, .6, [[1, 1, .18], [3.93, .28, .05], [9.2, .1, .02]]), .001) },
  campanelli: { v: .25, pan: .45, eco: .55, coda: .4, suona: true, fa: f => inviluppo(parziali(f, 1.3, [[1, 1, .5], [2.76, .35, .2], [5.4, .16, .08]]), .001) },
  piano: { v: .40, pan: -.05, eco: .4, coda: .35, corta: 1.6, fa: f => inviluppo(parziali(f, 2.6, Array.from({ length: 12 }, (_, i) => { const k = i + 1; return [k * Math.sqrt(1 + .0004 * k * k), (k === 7 ? .1 : 1) / k ** 1.25, 1.5 / (1 + .35 * i)]; })), .002) },
  basso: { v: .40, pan: 0, eco: 0, coda: .04, corta: .92, fa: f => inviluppo(somma(onda(f, 1.3, { scordate: [0, 5], taglio: s => 260 + f * 14 * Math.exp(-s / .07) + f * 2, q: .55 }), per(parziali(f, 1.3, [[1, 1, 1]]), .5)), .003, .8) },
  timpano: { v: .46, pan: -.1, eco: .35, coda: .4, suona: true, fa: f => inviluppo(somma(parziali(f, 1.1, [[1, 1, .4], [1.5, .5, .25], [1.99, .35, .2], [2.44, .2, .12]]), per(soffiata(.05, .01, .2), .3)), .002) },
  // an electric guitar with its fifth, driven until it growls; the same alone, for a melody; the whole orchestra on one blow
  chitarra: { v: .30, pan: -.42, eco: .08, tiene: true, coda: .05, corta: .9, fa: f => spinta(somma(onda(f, 1.5, { scordate: [-6, 5] }), per(onda(f * 1.4983, 1.5, { scordate: [-5, 7] }), .8)), 5, f, 3400) },
  solista: { v: .34, pan: .12, eco: .45, tiene: true, coda: .1, corta: .97, fa: f => spinta(onda(f, 1.5, { scordate: [-4, 4], vib: .007, vibDa: .2, vibHz: 5.8 }), 3.5, f, 4200) },
  botta: { v: .72, pan: 0, eco: .4, coda: .3, suona: true, fa: f => inviluppo(somma(...[.5, 1, 1.4983, 2].map(k => onda(f * k, .7, { scordate: [-9, 8], taglio: s => 700 + 5200 * Math.exp(-s / .1) })), per(soffiata(.06, .02, .3), .6)), .002, .17) },
  // the beep of an alarm: a narrow pulse, cut off at once
  allarme: { v: .36, pan: .06, eco: .3, coda: .02, suona: true, fa: f => inviluppo(onda(f, .13, { forza: k => Math.sin(Math.PI * k * .22) / k }), .002, .12) },
  cassa: { v: .55, pan: 0, eco: 0, tamburo: true, fa: () => somma(pelle(190, 48, .11, .35), per(soffiata(.02, .004, .5), .25)) },
  rullante: { v: .62, pan: .05, eco: .2, tamburo: true, fa: () => somma(per(pelle(300, 185, .06, .2), .7), per(soffiata(.3, .075, .25), .75)) },
  tom: { v: .5, pan: -.25, eco: .2, tamburo: true, fa: () => pelle(210, 105, .15, .5) },
  piatto: { v: .26, pan: .3, eco: 0, tamburo: true, fa: () => soffiata(.12, .03, .85) },
  aperto: { v: .22, pan: .3, eco: .05, tamburo: true, fa: () => soffiata(.4, .13, .85) },
  inverso: { v: .42, pan: .1, eco: .2, tamburo: true, fa: () => soffiata(1, 9, .75).map((v, i, a) => v * (i / a.length) ** 2.6) },   // a cymbal backwards: it lasts one second and leads to what follows
  crash: { v: .5, pan: -.3, eco: .2, tamburo: true, fa: () => inviluppo(somma(soffiata(1.8, .5, .7), per(parziali(1, 1.8, [[3170, .12, .4], [4510, .1, .3], [5870, .08, .3]]), 1)), .002) },
};
const GIRO = [.7, 1.4], CUCITO = .22;   // the part repeated in a held note, and how long its two ends are mixed so that the seam is not heard
// the recording of an instrument at a note: { dati: 16-bit samples as −1…1, giro }
export function campione(nome, alta) {
  const S = STRUMENTI[nome], x = S.fa(alta == null ? 0 : hz(alta)); let p = 0; 
  if (S.tiene) { const a = Math.round(GIRO[0] * HZ), b = Math.round(GIRO[1] * HZ), c = Math.round(CUCITO * HZ); for (let i = 0; i < c; i++) { const k = i / c; x[b - c + i] = x[b - c + i] * Math.cos(k * Math.PI / 2) + x[a - c + i] * Math.sin(k * Math.PI / 2); } }
  for (const v of x) p = Math.max(p, Math.abs(v));
  const fine = S.tiene ? 0 : Math.min(x.length, 400); for (let i = 0; i < fine; i++) x[x.length - 1 - i] *= i / fine;   // it ends at zero: no click
  return { dati: x.map(v => Math.round(v / p * 32767) / 32768), giro: S.tiene ? GIRO : null };
}
// a recording for every half octave is enough
export const radice = alta => alta == null ? null : Math.round(alta / 6) * 6;
export const serve = passi => [...new Set(passi.flat().map(n => `${n.voce}:${radice(n.alta) ?? ''}`))];

// the orchestra on an audio context (also one that only records, for the checks): → { prepara(keys), suona(note, when, sixteenth) }
export function orchestra(ctx, uscita) {
  const nastro = new Map(), asciutto = ctx.createGain(), eco = ctx.createGain(), ritardo = ctx.createDelay(1), torna = ctx.createGain(), scuro = ctx.createBiquadFilter(), ferma = ctx.createDynamicsCompressor();
  ritardo.delayTime.value = .19; torna.gain.value = .34; scuro.type = 'lowpass'; scuro.frequency.value = 2600; eco.connect(ritardo); ritardo.connect(scuro); scuro.connect(torna); torna.connect(ritardo); scuro.connect(asciutto);
  ferma.threshold.value = -7; ferma.knee.value = 6; ferma.ratio.value = 8; ferma.attack.value = .003; ferma.release.value = .16; asciutto.connect(ferma); ferma.connect(uscita);
  let conta = 0;
  return {
    // a few at a time: the page must not stop while they are computed
    async prepara(chiavi, pausa = () => new Promise(r => setTimeout(r))) { for (const k of chiavi) { if (nastro.has(k)) continue; const [voce, r] = k.split(':'), { dati, giro } = campione(voce, r === '' ? null : +r), b = ctx.createBuffer(1, dati.length, HZ); b.getChannelData(0).set(dati); nastro.set(k, { b, giro }); await pausa(); } },
    suona({ voce, alta, lunga, forza, scivola }, t, passo) {
      const r = radice(alta), S = STRUMENTI[voce], n = nastro.get(`${voce}:${r ?? ''}`); if (!n) return;
      const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner?.(), v = S.v * forza; s.buffer = n.b; 
      if (alta != null) { const k = 2 ** ((alta - r) / 12); if (scivola) { s.playbackRate.setValueAtTime(k * 2 ** (-2 / 12), t); s.playbackRate.exponentialRampToValueAtTime(k, t + .09); } else s.playbackRate.value = k; }
      // played softly an instrument is also darker, and no player is a machine: a few thousandths of a second late
      if (!S.tamburo) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.min(15000, 900 + 9000 * forza * forza); s.connect(f); f.connect(g); t += (rumore(conta++ * 31) + 1) * .004; } else s.connect(g);
       g.gain.setValueAtTime(v, t); let fine = t + n.b.duration / (alta == null ? 1 : 2 ** ((alta - r) / 12)) + (scivola ? .02 : 0);
      if (!S.tamburo && !S.suona) { const stop = t + lunga * passo * (S.corta || 1); if (S.tiene || stop < fine) { g.gain.setValueAtTime(v, stop); g.gain.linearRampToValueAtTime(0, stop + S.coda); fine = stop + S.coda; } }
      if (n.giro) { s.loop = true; [s.loopStart, s.loopEnd] = n.giro; }
      const u = p ? (p.pan.value = S.pan, g.connect(p), p) : g; u.connect(asciutto); if (S.eco) { const e = ctx.createGain(); e.gain.value = S.eco; u.connect(e); e.connect(eco); }
      s.start(t); s.stop(fine + .01);
    },
  };
}
